/**
 * src/components/wizard/wizardConstants.ts
 * Scopo: Costanti di configurazione, tipi locali ed helper di formattazione per il wizard di programmazione.
 * Usato da: WorkoutWizardView.tsx, WizardSetupForm.tsx, WizardClinicalConditionsSelector.tsx, WizardSessionCard.tsx, WizardUndoToast.tsx.
 * Dipende da: ../../types/clinical, ../../types/program, ../layout/navigation-config.
 */

import type { ClinicalCategory } from '../../types/clinical';
import type { FormattedExercise } from '../../types/program';
import type { CanonicalModuleItem } from '../layout/navigation-config';

export const TOAST_TIMEOUT_MS = 5000;
export const MAX_CONDITIONS_PREVIEW = 48;
export const HIGH_RPE_CAUTION_THRESHOLD = 8;
export const DEFAULT_ESTIMATED_MIN = 50;

export const CLINICAL_CATEGORY_LABELS: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
  colonna: 'Colonna Vertebrale',
  arti_superiori: 'Arti Superiori',
  arti_inferiori: 'Arti Inferiori',
  altri_distretti: 'Altri Distretti',
  sistemiche: 'Sistemiche e Metaboliche',
  reumatologiche: 'Reumatologiche',
  neurologiche: 'Neurologiche',
  post_chirurgiche: 'Post-Chirurgiche',
  speciali: 'Popolazioni Speciali',
});

export const EXCEL_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'programming',
  label: 'Esportazione Excel (.xlsx) & Wizard Clinico',
  shortLabel: 'Programmazione Pro',
  hash: '#programming',
  description:
    'Esporta i macrocicli periodizzati in formato Excel (.xlsx) multi-foglio e personalizza l\'anamnesi clinica.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Esportazione completa in Excel (.xlsx) multi-tab per staff e atleti',
    'Wizard anamnestico avanzato con 119 condizioni cliniche e triage automatico',
    'Gestione multi-atleta e sincronizzazione schede nel workspace Pro',
  ]),
};

/** Dati dell'ultimo esercizio rimosso per il ripristino tramite toast. */
export interface DeletedItem {
  phaseIndex: number;
  sessionDay: string;
  exerciseIndex: number;
  exercise: FormattedExercise;
}

/** Riferimento all'esercizio selezionato per la sostituzione tramite modale. */
export interface SwapTargetState {
  phaseIndex: number;
  sessionDay: string;
  exerciseIndex: number;
  exerciseName: string;
  primaryMuscle?: string;
}

/** Colori semantici associati a un livello di rischio clinico. */
export interface RiskBadgeColors {
  bg: string;
  border: string;
  text: string;
}

/**
 * Converte una chiave categoria clinica `snake_case` in etichetta italiana leggibile.
 *
 * @param category - Chiave categoria clinica dal catalogo
 * @returns Etichetta formattata per la UI
 */
export function formatClinicalCategoryLabel(category: string): string {
  if (category === 'Tutte') {
    return 'Tutte';
  }
  const mapped = CLINICAL_CATEGORY_LABELS[category as ClinicalCategory];
  if (mapped) {
    return mapped;
  }
  return category.replace(/_/g, ' ');
}

export const RISK_LEVEL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  high: 'Alto',
  medium: 'Medio',
  low: 'Basso',
});

export const EXERCISE_CATEGORY_LABELS: Readonly<Record<string, string>> = Object.freeze({
  Main: 'Principale',
  Primary: 'Principale',
  Accessory: 'Accessorio',
  Clinical: 'Clinico',
  Core: 'Core',
  Warmup: 'Riscaldamento',
  Cooldown: 'Defaticamento',
});

/**
 * Converte il codice del livello di rischio clinico (`low`, `medium`, `high`) in italiano.
 *
 * @param level - Codice livello di rischio clinico
 * @returns Etichetta italiana (`Basso`, `Medio`, `Alto`)
 */
export function formatRiskLevelLabel(level: string): string {
  return RISK_LEVEL_LABELS[level.trim().toLowerCase()] ?? 'Basso';
}

/**
 * Converte il codice categoria dell'esercizio (`Primary`, `Accessory`, `Main`, ecc.) in italiano.
 *
 * @param category - Codice categoria dell'esercizio
 * @returns Etichetta italiana leggibile
 */
export function formatExerciseCategoryLabel(category: string): string {
  return EXERCISE_CATEGORY_LABELS[category.trim()] ?? category;
}

/**
 * Restituisce i colori di sfondo, bordo e testo per il badge del livello di rischio clinico.
 *
 * @param level - Livello di rischio (`high`, `medium` o predefinito basso)
 * @returns Coppia cromatica ad alto contrasto per il tema scuro
 */
export function getRiskBadgeColor(level: string): RiskBadgeColors {
  switch (level) {
    case 'high':
      return { bg: '#450a0a', border: '#ef4444', text: '#fca5a5' };
    case 'medium':
      return { bg: '#451a03', border: '#f59e0b', text: '#fcd34d' };
    default:
      return { bg: '#064e3b', border: '#10b981', text: '#6ee7b7' };
  }
}
