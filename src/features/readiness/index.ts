/**
 * src/features/readiness/index.ts
 * Barrel export ordinato per il modulo Readiness Section (I 6 Pilastri Metodologici).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (file index.ts).
 */

export {
  ReadinessDashboardView,
  READINESS_VIEW_TITLE,
  READINESS_VIEW_SUBTITLE,
  READINESS_GATE_TITLE,
  READINESS_GATE_DESCRIPTION,
  type ReadinessDashboardViewProps,
} from './ReadinessDashboardView';

export {
  PvtBTestModal,
  PVTB_MODAL_MAX_WIDTH_PX,
  PVTB_MODAL_Z_INDEX,
  PVTB_MODAL_RADIUS_PX,
  type PvtBTestModalProps,
} from './PvtBTestModal';

export {
  DualTestingProtocolCard,
  DUAL_CARD_RADIUS_PX,
  type DualTestingProtocolCardProps,
} from './DualTestingProtocolCard';

export {
  DecoupledSubScoresChart,
  DECOUPLED_CARD_RADIUS_PX,
  DOMAIN_OPTIMAL_SCORE,
  DOMAIN_WARNING_SCORE,
  type DecoupledSubScoresChartProps,
} from './DecoupledSubScoresChart';

export {
  LoadModulationAdvisory,
  ADVISORY_CARD_RADIUS_PX,
  type LoadModulationAdvisoryProps,
} from './LoadModulationAdvisory';
