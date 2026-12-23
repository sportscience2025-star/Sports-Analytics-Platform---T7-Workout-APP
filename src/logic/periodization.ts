/**
 * src/logic/periodization.ts
 * Scopo: Facade sottile di retrocompatibilita per il motore deterministico di
 *        selezione della periodizzazione e generazione del macrociclo.
 * Usato da: src/logic/index.ts,
 *           src/services/api/local-simulation-adapter.ts,
 *           tests/periodization-safety.test.ts.
 * Dipende da: src/logic/periodization/constants,
 *             src/logic/periodization/phaseBlueprints,
 *             src/logic/periodization/methodSelector,
 *             src/logic/periodization/rationaleBuilder,
 *             src/logic/periodization/programGenerator.
 */

export {
  MIN_PROGRAM_WEEKS,
  MAX_PROGRAM_WEEKS,
  DEFAULT_PROGRAM_WEEKS,
  MIN_DAYS_PER_WEEK,
  MAX_DAYS_PER_WEEK,
  DEFAULT_DAYS_PER_WEEK,
  PERIODIZATION_DETAILS,
  type PeriodizationSelectionParams,
  type PeriodizationDetail,
} from './periodization/constants';

export { resolveClampedProgramWeeks } from './periodization/phaseBlueprints';

export {
  selectPeriodizationMethod,
  getSplitName,
  getPhaseSplitName,
} from './periodization/methodSelector';

export { generateScientificRationale } from './periodization/rationaleBuilder';

export { generateWorkoutProgram } from './periodization/programGenerator';
