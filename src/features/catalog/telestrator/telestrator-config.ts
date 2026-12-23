/**
 * src/features/catalog/telestrator/telestrator-config.ts
 * Scopo: Costanti di configurazione, tavolozze colori HUD, opzioni strumento e helper
 *        puri per la gestione del layer Telestrator Vettoriale Non Distruttivo.
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx e sottocomponenti in telestrator/.
 * Dipende da: src/types/tier.ts, src/components/common/ui-state-utils.ts,
 *             src/services/api/elite-club-collab-client.ts.
 */

import type { UserRole } from '../../../types/tier';
import { MIN_TOUCH_TARGET_PX } from '../../../components/common/ui-state-utils';
import type { TelestratorToolType } from '../../../services/api/elite-club-collab-client';

export const MIN_TELESTRATOR_TOUCH_PX = MIN_TOUCH_TARGET_PX;
export const DEFAULT_TELESTRATOR_STREAM_SRC = '/streams/elite/cam1_1080p.mp4';
export const DEFAULT_TELESTRATOR_STREAM_ID = 'cam_front_4k';
export const DEFAULT_TELESTRATOR_EXERCISE_ID = 'cli_01';
export const DEFAULT_TELESTRATOR_EXERCISE_NAME = 'Squat Biomeccanico 4K';
export const DEFAULT_TELESTRATOR_CLUB_ID = 'CLUB-RISERVATO';
export const DEFAULT_STROKE_WIDTH_PX = 3;

export const REQUIRED_POINTS_TWO = 2;
export const REQUIRED_POINTS_ANGLE = 3;
export const MOBILE_FILMSTRIP_FRAMES = 10;
export const DESKTOP_FILMSTRIP_FRAMES = 16;
export const TIME_FORMAT_DECIMALS = 2;
export const ANGLE_FORMAT_DECIMALS = 1;
export const MIN_NORM = 0;
export const MAX_NORM = 1;
export const PERCENT_SCALE = 100;

export const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

export interface TelestratorToolOption {
  readonly tool: TelestratorToolType;
  readonly label: string;
  readonly requiredPoints: number;
}

export interface HudColorSwatch {
  readonly hex: string;
  readonly label: string;
}

export const TELESTRATOR_TOOL_OPTIONS: readonly TelestratorToolOption[] = Object.freeze([
  { tool: 'line', label: 'Linea', requiredPoints: REQUIRED_POINTS_TWO },
  { tool: 'arrow', label: 'Freccia', requiredPoints: REQUIRED_POINTS_TWO },
  { tool: 'angle', label: 'Angolo (3 punti)', requiredPoints: REQUIRED_POINTS_ANGLE },
  { tool: 'focus_zone', label: 'Area focus', requiredPoints: REQUIRED_POINTS_TWO },
]);

export const TELESTRATOR_TOOL_LABELS: Readonly<Record<TelestratorToolType, string>> = Object.freeze({
  line: 'Linea',
  arrow: 'Freccia',
  angle: 'Angolo',
  focus_zone: 'Area focus',
});

export const HUD_COLOR_SWATCHES: readonly HudColorSwatch[] = Object.freeze([
  { hex: '#F0B429', label: 'Ambra HUD' },
  { hex: '#38BDF8', label: 'Ciano Biomeccanico' },
  { hex: '#34D399', label: 'Verde Valido' },
  { hex: '#FCA5A5', label: 'Rosso Rischio' },
  { hex: '#F3F5F7', label: 'Bianco Neutro' },
]);

/**
 * Converte il codice tecnico dello strumento telestrator in etichetta italiana leggibile.
 *
 * @param tool - Codice strumento (`line`, `arrow`, `angle`, `focus_zone`)
 * @returns Etichetta italiana per la UI
 */
export function formatTelestratorToolLabel(tool: TelestratorToolType): string {
  return TELESTRATOR_TOOL_LABELS[tool] ?? 'Annotazione';
}

/**
 * Restituisce il numero di vertici richiesti dallo strumento telestrator selezionato.
 *
 * @param tool - Tipo strumento vettoriale (`line`, `arrow`, `angle`, `focus_zone`)
 * @returns Numero di punti richiesti per chiudere la forma
 */
export function getRequiredPointsForTool(tool: TelestratorToolType): number {
  return tool === 'angle' ? REQUIRED_POINTS_ANGLE : REQUIRED_POINTS_TWO;
}

/**
 * Formatta un timestamp video in secondi con 2 decimali sicuri.
 *
 * @param timeSec - Timestamp in secondi
 * @returns Stringa formattata (es. `1.25 s`)
 */
export function formatTimestampSec(timeSec: number): string {
  const safe = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0;
  return `${safe.toFixed(TIME_FORMAT_DECIMALS)} s`;
}
