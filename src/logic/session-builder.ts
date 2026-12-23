/**
 * src/logic/session-builder.ts
 * Scopo: Facade sottile di retrocompatibilita per la composizione e generazione
 *        deterministica delle sedute di allenamento (WorkoutSession).
 * Usato da: src/logic/index.ts,
 *           src/logic/periodization/programGenerator.ts,
 *           tests/periodization-safety.test.ts.
 * Dipende da: src/logic/session/constants,
 *             src/logic/session/sessionBuilder.
 */

export {
  DELOAD_VOLUME_FACTOR,
  normalizeEquipmentLabel,
  computeDeloadSets,
  type BuildSessionOptions,
} from './session/constants';

export { buildWorkoutSession } from './session/sessionBuilder';
