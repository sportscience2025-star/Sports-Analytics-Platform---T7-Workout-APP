/**
 * src/features/programming/ProgrammingView.tsx
 * Visualizzatore e Generatore di Programmazione & Macrocicli (Cockpit Dark Theme).
 *
 * Conforme ad ADR-01 (Thin Client), Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React from 'react';
import { WorkoutWizardView } from '../../components/wizard/WorkoutWizardView';

/**
 * Componente principale del modulo Programmazione & Macrocicli.
 *
 * @returns Vista interattiva `WorkoutWizardView` collegata a TierContext e AthleteContext
 */
export const ProgrammingView: React.FC = () => {
  return <WorkoutWizardView />;
};

export default ProgrammingView;
