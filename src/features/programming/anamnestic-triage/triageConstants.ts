/**
 * src/features/programming/anamnestic-triage/triageConstants.ts
 * Scopo: Costanti di configurazione e tipi props per il wizard di triage anamnestico sulle 119 patologie.
 * Usato da: AnamnesticTriageWizard.tsx e sotto-componenti in anamnestic-triage/.
 * Dipende da: ../../types/clinical, ../../types/program, ../../services/api/contracts.
 */

import type { ClinicalCategory } from '../../../types/clinical';
import type { FormattedExercise } from '../../../types/program';
import type {
  MacrocycleTier2Response,
  Tier2PeriodizationModel,
} from '../../../services/api/contracts';

export const WIZARD_RADIUS_PX = 16;
export const DEFAULT_MACROCYCLE_WEEKS = 12;
export const DEFAULT_DAYS_PER_WEEK = 3;
export const MIN_DAYS_PER_WEEK = 2;
export const MAX_DAYS_PER_WEEK = 6;
export const DEFAULT_ATHLETE_ID_FALLBACK = 'athlete_tier2_active';
export const DEFAULT_ATHLETE_NAME_FALLBACK = 'Atleta Attivo';
export const DEFAULT_SPORT_VALUE = 'Preparazione Atletica';
export const MAX_TRIAGE_PREVIEW_ITEMS = 12;

export const SUCCESS_TEXT_SAFE = '#34D399';
export const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
export const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';

export const PATIENT_TYPE_OPTIONS: ReadonlyArray<{
  readonly value: 'Atleta' | 'Clinico' | 'Clinico_Anziano';
  readonly label: string;
}> = Object.freeze([
  { value: 'Atleta', label: 'Atleta' },
  { value: 'Clinico', label: 'Clinico' },
  { value: 'Clinico_Anziano', label: 'Clinico Anziano' },
]);

export const ROLE_DISPLAY_LABELS: Readonly<Record<string, string>> = Object.freeze({
  athlete: 'Atleta',
  sc_coach: 'Preparatore Atletico',
  head_coach: 'Allenatore Capo',
  physiotherapist: 'Fisioterapista',
  club_doctor: 'Medico Sociale',
  admin: 'Amministratore',
  researcher: 'Ricercatore',
});

export const LEVEL_OPTIONS: ReadonlyArray<'Principiante' | 'Intermedio' | 'Avanzato'> =
  Object.freeze(['Principiante', 'Intermedio', 'Avanzato']);

export const GOAL_OPTIONS: ReadonlyArray<'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione'> =
  Object.freeze(['Forza', 'Ipertrofia', 'Potenza', 'Resistenza', 'Definizione']);

export const MODEL_OPTIONS: ReadonlyArray<{
  readonly value: Tier2PeriodizationModel;
  readonly label: string;
  readonly description: string;
}> = Object.freeze([
  {
    value: 'DUP',
    label: 'DUP (Ondulata Giornaliera)',
    description: 'Rotazione infra-settimanale di Forza, Ipertrofia e Potenza (Rhea et al. 2002).',
  },
  {
    value: 'BLOCK',
    label: 'BLOCK (Periodizzazione a Blocchi)',
    description: 'Mesocicli sequenziali Accumulo -> Intensificazione -> Realizzazione (Issurin 2008).',
  },
]);

export const CATEGORY_DISPLAY_LABELS: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
  colonna: 'Colonna vertebrale',
  arti_superiori: 'Arti superiori',
  arti_inferiori: 'Arti inferiori',
  sistemiche: 'Sistemiche (Art. 348 c.p.)',
  neurologiche: 'Neurologiche (Art. 348 c.p.)',
  post_chirurgiche: 'Post-chirurgiche (Art. 348 c.p.)',
  reumatologiche: 'Reumatologiche',
  speciali: 'Speciali',
  altri_distretti: 'Altri distretti',
});

export interface AnamnesticTriageWizardProps {
  /** Eventuale macrociclo già generato da ripristinare al ritorno nella tab. */
  readonly initialMacrocycle?: MacrocycleTier2Response | null;
  /** Callback notificata alla generazione o modifica del macrociclo completo. */
  readonly onMacrocycleGenerated?: (response: MacrocycleTier2Response) => void;
  /** Callback inoltrata a MacrocyclePeriodizationView per avviare la seduta nel WorkoutPlayerView. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
  /** Mostra automaticamente MacrocyclePeriodizationView dopo la generazione (default: true). */
  readonly showEmbeddedPeriodization?: boolean;
}
