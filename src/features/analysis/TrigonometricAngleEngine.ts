/**
 * src/features/analysis/TrigonometricAngleEngine.ts
 * Motore trigonometrico deterministico puro 2D per goniometria articolare (FLOW-4A #04 - Tier 1).
 * Calcola l'angolo compreso tramite prodotto scalare normalizzato con protezione IEEE-754 [-1, 1],
 * correzione del rapporto d'aspetto intrinseco del media e selettore di convenzione clinica.
 *
 * Conforme ad ADR-01 (zero chiamate AI/RAG/BLE/programmazione), ADR-03 (gradi SI) e Regole 01/02/03.
 */

import type { NormalizedPoint2D } from '../../hooks/useVideoFrameStepper';
import { asDegrees, type Degrees } from '../../types/physics';
import { clampToRange, validateAngleDeg } from '../../utils/metrology-guard';

// ============================================================================
// COSTANTI GEOMETRICHE E DI PERSISTENZA TIER 1 (REGOLA 02)
// ============================================================================

/** Lunghezza minima normalizzata di ciascun segmento osseo per prevenire marker sovrapposti */
export const MIN_SEGMENT_NORMALIZED_LENGTH = 0.015;

/** Estremi del dominio chiuso della funzione arcocoseno */
export const MIN_COSINE_DOMAIN = -1;
export const MAX_COSINE_DOMAIN = 1;

/** Fattore di conversione radianti -> gradi sessagesimali */
export const RAD_TO_DEG = 180 / Math.PI;

/** Limiti angolari sessagesimali in gradi [0..180] */
export const STRAIGHT_ANGLE_DEG = 180;
export const MIN_ANGLE_DEG = 0;
export const MAX_ANGLE_DEG = 180;

/** Limiti delle coordinate normalizzate [0..1] rispetto al fotogramma media */
export const MIN_NORMALIZED_COORD = 0;
export const MAX_NORMALIZED_COORD = 1;

/** Rapporto d'aspetto neutro di ripiego quando le dimensioni del media non sono ancora note */
export const DEFAULT_ASPECT_RATIO = 1;

/** Chiave scoped su AthleteScopedStorage (Silo 1 Consumer) per lo storico angoli Tier 1 */
export const GONIOMETER_HISTORY_STORAGE_KEY = 't7_tier1_goniometer_angles_v1';

/** Limite massimo record salvati nello storico locale per singolo atleta */
export const MAX_SAVED_ANGLE_RECORDS = 50;

// ============================================================================
// TIPI & CONTRATTI DETERMINISTICI 2D
// ============================================================================

/** Convenzione goniometrica: angolo geometrico interno oppure complemento di flessione (180° - theta) */
export type AngleConvention = 'INCLUDED_ANGLE' | 'FLEXION_COMPLEMENT';

/** Distretti articolari principali supportati in Tier 1 (FLOW-4A) */
export type JointTargetId = 'KNEE' | 'HIP' | 'ANKLE' | 'ELBOW' | 'SHOULDER' | 'TRUNK';

/** Terna ordinata di marker normalizzati [0..1]: Prossimale -> Vertice -> Distale */
export interface GoniometerPointSet {
  readonly proximal: NormalizedPoint2D;
  readonly vertex: NormalizedPoint2D;
  readonly distal: NormalizedPoint2D;
}

/** Metadati anatomici e preset geometrici predefiniti per ciascuna articolazione */
export interface JointPresetMeta {
  readonly id: JointTargetId;
  readonly label: string;
  readonly proximalLabel: string;
  readonly vertexLabel: string;
  readonly distalLabel: string;
  readonly defaultConvention: AngleConvention;
  readonly defaultPoints: readonly [NormalizedPoint2D, NormalizedPoint2D, NormalizedPoint2D];
}

/** Codici di errore deterministici per validazione geometrica */
export type TrigonometricAngleErrorCode =
  | 'INVALID_COORDINATES'
  | 'DEGENERATE_SEGMENTS'
  | 'MATH_DOMAIN_ERROR';

/** Esito positivo del calcolo goniometrico deterministico */
export interface TrigonometricAngleSuccess {
  readonly isValid: true;
  readonly includedAngleDeg: Degrees;
  readonly displayAngleDeg: Degrees;
  readonly convention: AngleConvention;
  readonly segmentLengths: {
    readonly proximalToVertex: number;
    readonly vertexToDistal: number;
  };
  readonly aspectCorrected: boolean;
}

/** Esito di errore controllato del calcolo goniometrico */
export interface TrigonometricAngleFailure {
  readonly isValid: false;
  readonly errorCode: TrigonometricAngleErrorCode;
  readonly message: string;
}

/** Risultato discriminato del motore trigonometrico 2D */
export type TrigonometricAngleResult = TrigonometricAngleSuccess | TrigonometricAngleFailure;

/** Opzioni opzionali per il calcolo trigonometrico */
export interface CalculateTrigonometricAngleOptions {
  readonly convention?: AngleConvention;
  readonly aspectRatio?: number;
  readonly minSegmentLength?: number;
}

/** Record persistibile in Silo 1 Consumer (solo coordinate e gradi, mai byte video/foto) */
export interface SavedAngleMeasurement {
  readonly id: string;
  readonly jointTarget: JointTargetId;
  readonly jointLabel: string;
  readonly convention: AngleConvention;
  readonly includedAngleDeg: number;
  readonly displayAngleDeg: number;
  readonly points: GoniometerPointSet;
  readonly mediaKind: 'video' | 'image';
  readonly frameIndex: number | null;
  readonly timestampSec: number | null;
  readonly savedAt: string;
}

// ============================================================================
// CATALOGO ARTICOLAZIONI PRINCIPALI TIER 1
// ============================================================================

/** Preset anatomici deterministici per posizionamento rapido dei 3 marker A-B-C */
export const JOINT_PRESETS: readonly JointPresetMeta[] = Object.freeze([
  {
    id: 'KNEE',
    label: 'Ginocchio',
    proximalLabel: 'Gran Trocantere (Anca)',
    vertexLabel: 'Condilo Femorale (Ginocchio)',
    distalLabel: 'Malleolo Laterale (Caviglia)',
    defaultConvention: 'INCLUDED_ANGLE',
    defaultPoints: [
      { x: 0.44, y: 0.34 },
      { x: 0.56, y: 0.56 },
      { x: 0.43, y: 0.78 },
    ],
  },
  {
    id: 'HIP',
    label: 'Anca',
    proximalLabel: 'Acromion (Spalla)',
    vertexLabel: 'Gran Trocantere (Anca)',
    distalLabel: 'Condilo Femorale (Ginocchio)',
    defaultConvention: 'INCLUDED_ANGLE',
    defaultPoints: [
      { x: 0.52, y: 0.24 },
      { x: 0.45, y: 0.50 },
      { x: 0.57, y: 0.72 },
    ],
  },
  {
    id: 'ANKLE',
    label: 'Caviglia',
    proximalLabel: 'Condilo Femorale (Ginocchio)',
    vertexLabel: 'Malleolo Laterale (Caviglia)',
    distalLabel: 'Quinto Metatarso (Punta Piede)',
    defaultConvention: 'INCLUDED_ANGLE',
    defaultPoints: [
      { x: 0.44, y: 0.40 },
      { x: 0.48, y: 0.72 },
      { x: 0.64, y: 0.76 },
    ],
  },
  {
    id: 'ELBOW',
    label: 'Gomito',
    proximalLabel: 'Acromion (Spalla)',
    vertexLabel: 'Epicondilo (Gomito)',
    distalLabel: 'Processo Stiloideo (Polso)',
    defaultConvention: 'INCLUDED_ANGLE',
    defaultPoints: [
      { x: 0.40, y: 0.28 },
      { x: 0.46, y: 0.52 },
      { x: 0.62, y: 0.46 },
    ],
  },
  {
    id: 'SHOULDER',
    label: 'Spalla',
    proximalLabel: 'Gran Trocantere (Anca)',
    vertexLabel: 'Acromion (Spalla)',
    distalLabel: 'Epicondilo (Gomito)',
    defaultConvention: 'FLEXION_COMPLEMENT',
    defaultPoints: [
      { x: 0.44, y: 0.64 },
      { x: 0.45, y: 0.34 },
      { x: 0.62, y: 0.42 },
    ],
  },
  {
    id: 'TRUNK',
    label: 'Inclinazione Tronco',
    proximalLabel: 'Acromion (Spalla)',
    vertexLabel: 'Gran Trocantere (Anca)',
    distalLabel: 'Riferimento Verticale Anca',
    defaultConvention: 'FLEXION_COMPLEMENT',
    defaultPoints: [
      { x: 0.55, y: 0.28 },
      { x: 0.45, y: 0.58 },
      { x: 0.45, y: 0.80 },
    ],
  },
]);

// ============================================================================
// FUNZIONI HELPER PURE DI GEOMETRIA 2D
// ============================================================================

/**
 * Verifica che una singola coordinata normalizzata sia finita e compresa in [0, 1].
 *
 * @param point Punto 2D candidato
 * @returns true se x e y sono finiti ed entro i limiti normalizzati [0..1]
 */
function isValidNormalizedPoint(point: NormalizedPoint2D): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= MIN_NORMALIZED_COORD &&
    point.x <= MAX_NORMALIZED_COORD &&
    point.y >= MIN_NORMALIZED_COORD &&
    point.y <= MAX_NORMALIZED_COORD
  );
}

/**
 * Restituisce i metadati e i preset anatomici per il distretto articolare richiesto.
 *
 * @param jointId Identificativo articolare (es. 'KNEE', 'HIP')
 * @returns Metadati completi dell'articolazione (fallback su KNEE)
 */
export function getJointPresetMeta(jointId: JointTargetId): JointPresetMeta {
  const matched = JOINT_PRESETS.find((preset) => preset.id === jointId);
  return matched ?? JOINT_PRESETS[0];
}

/**
 * Converte un angolo geometrico interno [0..180] secondo la convenzione goniometrica selezionata.
 *
 * @param includedAngleDeg Angolo compreso tra i due segmenti [0..180]
 * @param convention Convenzione di lettura ('INCLUDED_ANGLE' o 'FLEXION_COMPLEMENT')
 * @returns Angolo tipizzato Degrees limitato in [0..180]
 */
export function convertAngleConvention(
  includedAngleDeg: number,
  convention: AngleConvention
): Degrees {
  const clampedIncluded = clampToRange(includedAngleDeg, MIN_ANGLE_DEG, MAX_ANGLE_DEG);
  if (convention === 'FLEXION_COMPLEMENT') {
    const complement = clampToRange(STRAIGHT_ANGLE_DEG - clampedIncluded, MIN_ANGLE_DEG, MAX_ANGLE_DEG);
    return asDegrees(complement);
  }
  return asDegrees(clampedIncluded);
}

/**
 * Calcola in modo deterministico l'angolo articolare 2D formato dai vettori (vertex -> proximal)
 * e (vertex -> distal) tramite prodotto scalare normalizzato e arcocoseno.
 * Applica correzione isotropica del rapporto d'aspetto del media, guardia segmenti degeneri
 * e clamping sul dominio chiuso [-1, 1] per prevenire NaN IEEE-754.
 *
 * @param points Terna ordinata { proximal, vertex, distal } in coordinate normalizzate [0..1]
 * @param options Opzioni di convenzione angolare, aspectRatio (width/height) e soglia segmento minimo
 * @returns Risultato tipizzato TrigonometricAngleResult con gradi SI o errore strutturato
 */
export function calculateTrigonometricAngle(
  points: GoniometerPointSet,
  options?: CalculateTrigonometricAngleOptions
): TrigonometricAngleResult {
  const { proximal, vertex, distal } = points;

  if (
    !isValidNormalizedPoint(proximal) ||
    !isValidNormalizedPoint(vertex) ||
    !isValidNormalizedPoint(distal)
  ) {
    return {
      isValid: false,
      errorCode: 'INVALID_COORDINATES',
      message: 'Coordinate dei marker fuori dall\'intervallo normalizzato [0..1] o non finite.',
    };
  }

  const convention: AngleConvention = options?.convention ?? 'INCLUDED_ANGLE';
  const rawAspect = options?.aspectRatio;
  const aspectCorrected =
    typeof rawAspect === 'number' && Number.isFinite(rawAspect) && rawAspect > 0;
  const safeAspect = aspectCorrected ? rawAspect : DEFAULT_ASPECT_RATIO;

  const rawMinSegment = options?.minSegmentLength;
  const minSegment =
    typeof rawMinSegment === 'number' && Number.isFinite(rawMinSegment) && rawMinSegment > 0
      ? rawMinSegment
      : MIN_SEGMENT_NORMALIZED_LENGTH;

  // Scala la componente orizzontale per il rapporto d'aspetto reale (width / height)
  // cosi un angolo retto 90° sul video 16:9 rimane 90° anche in coordinate normalizzate [0..1].
  const ux = (proximal.x - vertex.x) * safeAspect;
  const uy = proximal.y - vertex.y;
  const vx = (distal.x - vertex.x) * safeAspect;
  const vy = distal.y - vertex.y;

  const magU = Math.hypot(ux, uy);
  const magV = Math.hypot(vx, vy);

  if (magU < minSegment || magV < minSegment) {
    return {
      isValid: false,
      errorCode: 'DEGENERATE_SEGMENTS',
      message: 'Impossibile calcolare l\'angolo: distanzia i marker per definire i segmenti corporei.',
    };
  }

  const dotProduct = ux * vx + uy * vy;
  const denominator = magU * magV;
  const rawCosine = dotProduct / denominator;

  // Guardia IEEE-754: evita valori come 1.0000000000000002 che causerebbero Math.acos -> NaN
  const clampedCosine = clampToRange(rawCosine, MIN_COSINE_DOMAIN, MAX_COSINE_DOMAIN);
  const rawAngleDeg = Math.acos(clampedCosine) * RAD_TO_DEG;

  if (!Number.isFinite(rawAngleDeg)) {
    return {
      isValid: false,
      errorCode: 'MATH_DOMAIN_ERROR',
      message: 'Errore di dominio matematico nel calcolo arcocoseno.',
    };
  }

  const clampedAngleDeg = clampToRange(rawAngleDeg, MIN_ANGLE_DEG, MAX_ANGLE_DEG);
  const validation = validateAngleDeg(clampedAngleDeg, asDegrees(MIN_ANGLE_DEG), {
    customMin: MIN_ANGLE_DEG,
    customMax: MAX_ANGLE_DEG,
  });

  if (!validation.isValid) {
    return {
      isValid: false,
      errorCode: 'MATH_DOMAIN_ERROR',
      message: validation.message,
    };
  }

  const includedAngleDeg = validation.value;
  const displayAngleDeg = convertAngleConvention(includedAngleDeg, convention);

  return {
    isValid: true,
    includedAngleDeg,
    displayAngleDeg,
    convention,
    segmentLengths: {
      proximalToVertex: magU,
      vertexToDistal: magV,
    },
    aspectCorrected,
  };
}
