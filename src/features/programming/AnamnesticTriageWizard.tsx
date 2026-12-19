/**
 * src/features/programming/AnamnesticTriageWizard.tsx
 * Wizard Tier 2/3 per il Triage Anamnestico sulle 119 Patologie Cliniche e la Generazione
 * del Macrociclo 4-24 Settimane (DUP / BLOCK, FLOW-3B #09).
 *
 * Funzionalita:
 * - Protetto con `FeatureGate` `requiredTier="tier2"`.
 * - Legge atleta attivo da `useAthleteContext()`, RBAC/Tier/Silo da `useTier()` e `T7EngineAdapter` da `useEngineApi()`.
 * - Selettore multiplo sulle 119 patologie da `src/data/conditions` filtrabile per categoria e testo.
 * - Guardia legale Art. 348 c.p. tramite `evaluateClinicalRoleGuard` + `ClinicalRedFlagAlert` per patologie
 *   neurologiche, sistemiche o post-chirurgiche gestite da ruolo non sanitario o senza licenza.
 * - Visualizza il classificatore ternario (`EXCLUDED`, `ADAPTED`, `AVAILABLE`) e passa il macrociclo
 *   generato (`MacrocycleTier2Response`) alla vista `MacrocyclePeriodizationView` o callback `onMacrocycleGenerated`.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary (zero import da src/logic/, src/physics/, src/rag/).
 * - GDPR Art. 9: ZERO TierGatedAdBanner su viste cliniche/anamnestiche.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClinicalCategory, ClinicalCondition } from '../../types/clinical';
import type { FormattedExercise } from '../../types/program';
import { TIER_LEVEL_CONSUMER, isOrthopedicRehabClinician } from '../../types/tier';
import { allConditions } from '../../data/conditions';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { useEngineApi } from '../../services/api/useEngineApi';
import type {
  AnamnesticTriageResponse,
  MacrocycleTier2Response,
  Tier2PeriodizationModel,
} from '../../services/api/contracts';
import {
  DELOAD_VOLUME_REDUCTION_PCT,
  MAX_TIER2_MACROCYCLE_WEEKS,
  MIN_TIER2_MACROCYCLE_WEEKS,
  TIER2_AI_QUOTA_PCT,
  evaluateClinicalRoleGuard,
  generateTier2Macrocycle,
  resolveTier2EffectiveSilo,
  runAnamnesticTriage119,
  validateAndClampTier2Weeks,
} from '../../services/api/anamnestic-periodization-client';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ClinicalRedFlagAlert,
  type ClinicalRedFlagPayload,
} from '../../components/common/ClinicalRedFlagAlert';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { MacrocyclePeriodizationView } from './MacrocyclePeriodizationView';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE WIZARD ANAMNESTICO 119 (REGOLA 02)
// ============================================================================

const WIZARD_RADIUS_PX = 16;
const DEFAULT_MACROCYCLE_WEEKS = 12;
const DEFAULT_DAYS_PER_WEEK = 3;
const MIN_DAYS_PER_WEEK = 2;
const MAX_DAYS_PER_WEEK = 6;
const DEFAULT_ATHLETE_ID_FALLBACK = 'athlete_tier2_active';
const DEFAULT_ATHLETE_NAME_FALLBACK = 'Atleta Attivo';
const DEFAULT_SPORT_VALUE = 'Preparazione Atletica';
const MAX_TRIAGE_PREVIEW_ITEMS = 12;

const SUCCESS_TEXT_SAFE = '#34D399';
const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';

const PATIENT_TYPE_OPTIONS: ReadonlyArray<{
  readonly value: 'Atleta' | 'Clinico' | 'Clinico_Anziano';
  readonly label: string;
}> = Object.freeze([
  { value: 'Atleta', label: 'Atleta' },
  { value: 'Clinico', label: 'Clinico' },
  { value: 'Clinico_Anziano', label: 'Clinico Anziano' },
]);

const ROLE_DISPLAY_LABELS: Readonly<Record<string, string>> = Object.freeze({
  athlete: 'Atleta',
  sc_coach: 'Preparatore Atletico',
  head_coach: 'Allenatore Capo',
  physiotherapist: 'Fisioterapista',
  club_doctor: 'Medico Sociale',
  admin: 'Amministratore',
  researcher: 'Ricercatore',
});

const LEVEL_OPTIONS: ReadonlyArray<'Principiante' | 'Intermedio' | 'Avanzato'> =
  Object.freeze(['Principiante', 'Intermedio', 'Avanzato']);

const GOAL_OPTIONS: ReadonlyArray<'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione'> =
  Object.freeze(['Forza', 'Ipertrofia', 'Potenza', 'Resistenza', 'Definizione']);

const MODEL_OPTIONS: ReadonlyArray<{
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

const CATEGORY_DISPLAY_LABELS: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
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
  /** Mostra automaticamente MacrocyclePeriodizationView sotto/al posto del wizard dopo la generazione (default: true). */
  readonly showEmbeddedPeriodization?: boolean;
}

/**
 * Contenuto interno protetto dal FeatureGate Pro della Programmazione Clinica (6 Mesi).
 *
 * @param props - Macrociclo iniziale opzionale, callback di generazione e lancio player
 * @returns Wizard anamnestico e vista risultato macrociclo
 */
const AnamnesticTriageWizardContent: React.FC<AnamnesticTriageWizardProps> = ({
  initialMacrocycle = null,
  onMacrocycleGenerated,
  onLaunchSessionInPlayer,
  showEmbeddedPeriodization = true,
}) => {
  const { selectedAthlete, athleteFullName, isInjuredOrRehab } = useAthleteContext();
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const { adapter } = useEngineApi();

  const resolvedAthleteId = selectedAthlete?.id ?? DEFAULT_ATHLETE_ID_FALLBACK;
  const resolvedAthleteName = sanitizeDisplayText(
    athleteFullName,
    DEFAULT_ATHLETE_NAME_FALLBACK
  );

  const [injuryHistoryNotes, setInjuryHistoryNotes] = useState<string>('');
  const [patientType, setPatientType] = useState<'Atleta' | 'Clinico' | 'Clinico_Anziano'>(() =>
    isInjuredOrRehab ? 'Clinico' : 'Atleta'
  );
  const [level, setLevel] = useState<'Principiante' | 'Intermedio' | 'Avanzato'>('Intermedio');
  const [goal, setGoal] = useState<'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione'>('Forza');
  const [sport, setSport] = useState<string>(DEFAULT_SPORT_VALUE);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(DEFAULT_DAYS_PER_WEEK);
  const [durationWeeks, setDurationWeeks] = useState<number>(DEFAULT_MACROCYCLE_WEEKS);
  const [model, setModel] = useState<Tier2PeriodizationModel>('DUP');

  const [selectedConditionIds, setSelectedConditionIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<ClinicalCategory | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [triagePreview, setTriagePreview] = useState<AnamnesticTriageResponse | null>(null);
  const [isTriaging, setIsTriaging] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generatedMacrocycle, setGeneratedMacrocycle] = useState<MacrocycleTier2Response | null>(
    () => initialMacrocycle
  );
  const [activeSubView, setActiveSubView] = useState<'wizard' | 'periodization'>(() =>
    initialMacrocycle && showEmbeddedPeriodization ? 'periodization' : 'wizard'
  );
  const [focusedControlId, setFocusedControlId] = useState<string | null>(null);
  const lastAthleteIdRef = useRef<string>(resolvedAthleteId);

  // Reset completo stato clinico e anamnestico al cambio atleta nel selettore globale
  useEffect(() => {
    if (resolvedAthleteId === lastAthleteIdRef.current) {
      return;
    }
    lastAthleteIdRef.current = resolvedAthleteId;
    setInjuryHistoryNotes('');
    setSelectedConditionIds([]);
    setPatientType(isInjuredOrRehab ? 'Clinico' : 'Atleta');
    setTriagePreview(null);
    setGeneratedMacrocycle(null);
    setActiveSubView('wizard');
    setErrorMessage(null);
  }, [resolvedAthleteId, isInjuredOrRehab]);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedControlId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const availableCategories = useMemo<readonly ClinicalCategory[]>(() => {
    const set = new Set<ClinicalCategory>();
    for (const cond of allConditions) {
      set.add(cond.category);
    }
    return Array.from(set);
  }, []);

  const selectedConditions = useMemo<readonly ClinicalCondition[]>(() => {
    const idSet = new Set(selectedConditionIds);
    return allConditions.filter((cond) => idSet.has(cond.id));
  }, [selectedConditionIds]);

  const filteredConditions = useMemo<readonly ClinicalCondition[]>(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return allConditions.filter((cond) => {
      if (categoryFilter !== 'ALL' && cond.category !== categoryFilter) {
        return false;
      }
      if (normalizedSearch.length === 0) {
        return true;
      }
      const haystack = `${cond.id} ${cond.name} ${cond.nameEn ?? ''} ${cond.description} ${cond.category}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [categoryFilter, searchQuery]);

  // Valutazione deterministica immediata della guardia Art. 348 c.p.
  const clinicalRoleGuard = useMemo(
    () => evaluateClinicalRoleGuard(role, hasClinicalLicense, selectedConditions),
    [role, hasClinicalLicense, selectedConditions]
  );

  // Triage reattivo sulle 119 patologie tramite T7EngineAdapter (ADR-01)
  useEffect(() => {
    if (tier === TIER_LEVEL_CONSUMER) {
      return;
    }

    let cancelled = false;
    const executePreviewTriage = async (): Promise<void> => {
      setIsTriaging(true);
      try {
        const effectiveSilo = resolveTier2EffectiveSilo(tier, dataSilo);
        const result = await runAnamnesticTriage119(adapter, {
          athleteId: resolvedAthleteId,
          selectedConditionIds,
          injuryHistoryNotes,
          role,
          hasClinicalLicense,
          siloPartition: effectiveSilo,
          tier,
        });
        if (!cancelled) {
          setTriagePreview(result);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Errore durante il triage anamnestico 119.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsTriaging(false);
        }
      }
    };

    void executePreviewTriage();

    return () => {
      cancelled = true;
    };
  }, [
    tier,
    dataSilo,
    adapter,
    resolvedAthleteId,
    selectedConditionIds,
    injuryHistoryNotes,
    role,
    hasClinicalLicense,
  ]);

  const toggleCondition = useCallback((conditionId: string): void => {
    setSelectedConditionIds((prev) =>
      prev.includes(conditionId)
        ? prev.filter((id) => id !== conditionId)
        : [...prev, conditionId]
    );
  }, []);

  const handleClearConditions = useCallback((): void => {
    setSelectedConditionIds([]);
  }, []);

  const handleGenerateMacrocycle = useCallback(async (): Promise<void> => {
    if (clinicalRoleGuard.requiresClinicalSupervision) {
      setErrorMessage(
        clinicalRoleGuard.warningMessage ??
          'Generazione bloccata ex Art. 348 c.p.: richiesta supervisione e licenza sanitaria abilitata.'
      );
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);

    try {
      const clampedWeeks = validateAndClampTier2Weeks(durationWeeks);
      const effectiveSilo = resolveTier2EffectiveSilo(tier, dataSilo);
      const effectivePatientType: 'Atleta' | 'Clinico' | 'Clinico_Anziano' =
        patientType === 'Clinico_Anziano'
          ? 'Clinico_Anziano'
          : selectedConditions.length > 0
            ? 'Clinico'
            : patientType;

      const response = await generateTier2Macrocycle(adapter, {
        athleteId: resolvedAthleteId,
        athleteName: resolvedAthleteName,
        durationWeeks: clampedWeeks,
        daysPerWeek,
        model,
        goal,
        level,
        sport,
        patientType: effectivePatientType,
        selectedConditionIds,
        injuryHistoryNotes,
        role,
        hasClinicalLicense,
        siloPartition: effectiveSilo,
        tier,
      });

      setTriagePreview(response.triage);
      setGeneratedMacrocycle(response);
      if (typeof onMacrocycleGenerated === 'function') {
        onMacrocycleGenerated(response);
      }
      if (showEmbeddedPeriodization) {
        setActiveSubView('periodization');
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Errore durante la generazione del macrociclo anamnestico.'
      );
    } finally {
      setIsGenerating(false);
    }
  }, [
    clinicalRoleGuard.requiresClinicalSupervision,
    clinicalRoleGuard.warningMessage,
    durationWeeks,
    tier,
    dataSilo,
    adapter,
    resolvedAthleteId,
    resolvedAthleteName,
    daysPerWeek,
    model,
    goal,
    level,
    sport,
    selectedConditions.length,
    patientType,
    selectedConditionIds,
    injuryHistoryNotes,
    role,
    hasClinicalLicense,
    onMacrocycleGenerated,
    showEmbeddedPeriodization,
  ]);

  const redFlagPayload = useMemo<ClinicalRedFlagPayload | null>(() => {
    if (!clinicalRoleGuard.requiresClinicalSupervision || !clinicalRoleGuard.warningMessage) {
      return null;
    }
    const restrictedItems = selectedConditions.filter((c) =>
      c.category === 'neurologiche' || c.category === 'sistemiche' || c.category === 'post_chirurgiche'
    );
    return {
      id: 'art348-supervision-guard',
      athleteName: resolvedAthleteName,
      severity: 'hard_stop',
      rtpColor: 'red',
      operationalSummary: clinicalRoleGuard.warningMessage,
      motorLimitations: [
        ...restrictedItems.map(
          (item) => `${item.name} [${CATEGORY_DISPLAY_LABELS[item.category] ?? item.category}]`
        ),
        'Richiesto nulla osta scritto e supervisione di Medico o Fisioterapista abilitato (Art. 348 c.p.).',
      ],
      authorizingClinicianLabel: 'Guardia Normativa Art. 348 c.p.',
      restrictedClinicalDetail:
        injuryHistoryNotes.trim().length > 0
          ? `Note anamnestiche inserite: ${injuryHistoryNotes.trim()}`
          : 'Dettagli clinici e diagnostici riservati allo staff sanitario abilitato.',
      requiresDualSign: true,
      isDoctorSigned: isOrthopedicRehabClinician(role) && hasClinicalLicense,
      isCoachSigned: true,
    };
  }, [
    clinicalRoleGuard,
    selectedConditions,
    resolvedAthleteName,
    injuryHistoryNotes,
    role,
    hasClinicalLicense,
  ]);

  const handleMacrocycleUpdated = useCallback(
    (updated: MacrocycleTier2Response): void => {
      setGeneratedMacrocycle(updated);
      onMacrocycleGenerated?.(updated);
    },
    [onMacrocycleGenerated]
  );

  if (showEmbeddedPeriodization && activeSubView === 'periodization' && generatedMacrocycle) {
    return (
      <MacrocyclePeriodizationView
        macrocycle={generatedMacrocycle}
        onMacrocycleChange={handleMacrocycleUpdated}
        onLaunchSessionInPlayer={onLaunchSessionInPlayer}
        onBackToWizard={() => setActiveSubView('wizard')}
      />
    );
  }

  const roleLabel = ROLE_DISPLAY_LABELS[role] ?? 'Staff Tecnico';

  return (
    <section
      aria-label="Programmazione Clinica (6 Mesi) e Valutazione Anamnestica"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione Anamnestica */}
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${WIZARD_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: ACCENT_CYAN,
            }}
          >
            PROGRAMMAZIONE CLINICA (6 MESI) • VALIDAZIONE DETERMINISTICA ({TIER2_AI_QUOTA_PCT}%)
          </span>
          <span style={{ fontSize: '0.76rem', color: TEXT_MUTED_SAFE }}>
            Atleta: {resolvedAthleteName} | Ruolo: {roleLabel} | Licenza Clinica:{' '}
            {hasClinicalLicense ? 'Attiva' : 'Non sanitaria'}
          </span>
        </div>

        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
          Programmazione Clinica (6 Mesi) — Anamnesi su {allConditions.length} Patologie
        </h2>
        <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST, lineHeight: 1.5 }}>
          Seleziona eventuali patologie dal catalogo clinico ({allConditions.length} condizioni),
          inserisci la storia degli infortuni pregressi e configura il programma DUP o BLOCK fino a 24 settimane con
          scarico automatico -{DELOAD_VOLUME_REDUCTION_PCT}%.
        </p>
      </div>

      {/* Guardia Legale Art. 348 c.p. tramite ClinicalRedFlagAlert */}
      {redFlagPayload && (
        <ClinicalRedFlagAlert
          payload={redFlagPayload}
          variant="banner"
          roleOverride={role}
          hasClinicalLicenseOverride={hasClinicalLicense}
        />
      )}

      {/* Parametri Periodizzazione e Storia Clinica */}
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${WIZARD_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          1. Anamnesi Pregressa & Architettura Macrociclo (4-24 Settimane)
        </h3>

        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            fontSize: '0.8rem',
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          Storia clinica e infortuni pregressi (GDPR Art. 9)
          <textarea
            rows={3}
            value={injuryHistoryNotes}
            onChange={(e) => setInjuryHistoryNotes(e.target.value)}
            placeholder="Es. Pregressa ricostruzione LCA dx (2024), lombalgia ricorrente in flessione sotto carico..."
            style={{
              width: '100%',
              padding: '0.65rem 0.8rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              boxSizing: 'border-box',
              resize: 'vertical',
            }}
          />
        </label>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
            gap: '0.8rem',
          }}
        >
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Profilo Soggetto
            <select
              value={patientType}
              onChange={(e) =>
                setPatientType(e.target.value as 'Atleta' | 'Clinico' | 'Clinico_Anziano')
              }
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            >
              {PATIENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Livello Prestativo
            <select
              value={level}
              onChange={(e) =>
                setLevel(e.target.value as 'Principiante' | 'Intermedio' | 'Avanzato')
              }
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            >
              {LEVEL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Obiettivo Primario
            <select
              value={goal}
              onChange={(e) =>
                setGoal(
                  e.target.value as
                    | 'Forza'
                    | 'Ipertrofia'
                    | 'Potenza'
                    | 'Resistenza'
                    | 'Definizione'
                )
              }
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            >
              {GOAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Sport / Disciplina
            <input
              type="text"
              value={sport}
              onChange={(e) => setSport(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            />
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Durata Macrociclo ({MIN_TIER2_MACROCYCLE_WEEKS}-{MAX_TIER2_MACROCYCLE_WEEKS} sett.)
            <input
              type="number"
              min={MIN_TIER2_MACROCYCLE_WEEKS}
              max={MAX_TIER2_MACROCYCLE_WEEKS}
              value={durationWeeks}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                if (Number.isFinite(parsed)) {
                  setDurationWeeks(
                    Math.min(
                      MAX_TIER2_MACROCYCLE_WEEKS,
                      Math.max(MIN_TIER2_MACROCYCLE_WEEKS, parsed)
                    )
                  );
                }
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            />
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              fontSize: '0.78rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Frequenza Settimanale ({MIN_DAYS_PER_WEEK}-{MAX_DAYS_PER_WEEK} gg/sett.)
            <input
              type="number"
              min={MIN_DAYS_PER_WEEK}
              max={MAX_DAYS_PER_WEEK}
              value={daysPerWeek}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                if (Number.isFinite(parsed)) {
                  setDaysPerWeek(
                    Math.min(MAX_DAYS_PER_WEEK, Math.max(MIN_DAYS_PER_WEEK, parsed))
                  );
                }
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
              }}
            />
          </label>
        </div>

        {/* Selezione Modello DUP / BLOCK */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, fontWeight: 700 }}>
            Modello Periodizzazione
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: '0.65rem',
            }}
          >
            {MODEL_OPTIONS.map((opt) => {
              const selected = model === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setModel(opt.value)}
                  onFocus={(e) => handleFocus(`model-${opt.value}`, e)}
                  onBlur={handleBlur}
                  aria-pressed={selected}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.75rem 0.9rem',
                    borderRadius: '12px',
                    border: `1px solid ${selected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: selected ? 'rgba(56, 189, 248, 0.12)' : SURFACE_DARK_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.2rem',
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControlId === `model-${opt.value}`),
                  }}
                >
                  <span style={{ fontSize: '0.86rem', fontWeight: 800 }}>{opt.label}</span>
                  <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {opt.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selettore Multiplo sulle 119 Patologie */}
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${WIZARD_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            2. Selettore Multiplo Patologie Cliniche ({selectedConditionIds.length} /{' '}
            {allConditions.length} selezionate)
          </h3>

          {selectedConditionIds.length > 0 && (
            <button
              type="button"
              onClick={handleClearConditions}
              onFocus={(e) => handleFocus('clear-conditions', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_SECONDARY_CONTRAST,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === 'clear-conditions'),
              }}
            >
              Azzera Selezioni
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '0.65rem',
          }}
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtra per nome patologia, distretto o esclusione..."
            aria-label="Cerca tra le 119 patologie cliniche"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          />

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ClinicalCategory | 'ALL')}
            aria-label="Filtra per categoria clinica"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          >
            <option value="ALL">Tutte le categorie ({allConditions.length})</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_DISPLAY_LABELS[cat] ?? cat}
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            maxHeight: '280px',
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))',
            gap: '0.5rem',
            paddingRight: '0.25rem',
          }}
        >
          {filteredConditions.map((cond) => {
            const isSelected = selectedConditionIds.includes(cond.id);
            const isHighRisk = cond.riskLevel === 'high';
            return (
              <button
                key={cond.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleCondition(cond.id)}
                onFocus={(e) => handleFocus(`cond-${cond.id}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.55rem 0.75rem',
                  borderRadius: '10px',
                  border: `1px solid ${
                    isSelected
                      ? isHighRisk
                        ? ERROR_BORDER_COLOR
                        : ACCENT_CYAN
                      : SURFACE_BORDER_SUBTLE
                  }`,
                  backgroundColor: isSelected
                    ? isHighRisk
                      ? ERROR_SURFACE_BG
                      : 'rgba(56, 189, 248, 0.12)'
                    : SURFACE_DARK_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedControlId === `cond-${cond.id}`),
                }}
              >
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>{cond.name}</span>
                <span style={{ fontSize: '0.68rem', color: TEXT_MUTED_SAFE }}>
                  {CATEGORY_DISPLAY_LABELS[cond.category] ?? cond.category} • Rischio{' '}
                  {cond.riskLevel.toUpperCase()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Output Classificatore Ternario (EXCLUDED / ADAPTED / AVAILABLE) */}
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${WIZARD_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            3. Classificazione Sicurezza Esercizi (Escluso / Adattato / Idoneo)
          </h3>
          <span style={{ fontSize: '0.76rem', color: TEXT_MUTED_SAFE }}>
            {isTriaging ? 'Aggiornamento valutazione clinica...' : 'Valutazione clinica aggiornata'}
          </span>
        </div>

        {triagePreview && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                gap: '0.7rem',
              }}
            >
              <div
                data-triage-bucket="EXCLUDED"
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  backgroundColor: ERROR_SURFACE_BG,
                  border: `1px solid ${ERROR_BORDER_COLOR}`,
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: ERROR_TEXT_SAFE }}>
                  Escluso (Vietati)
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
                  {triagePreview.summary.excludedCount}
                </div>
              </div>

              <div
                data-triage-bucket="ADAPTED"
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  backgroundColor: WARNING_SURFACE_BG,
                  border: `1px solid ${WARNING_BORDER_COLOR}`,
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>
                  Adattato
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
                  {triagePreview.summary.adaptedCount}
                </div>
              </div>

              <div
                data-triage-bucket="AVAILABLE"
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  backgroundColor: SUCCESS_SURFACE_BG,
                  border: `1px solid ${SUCCESS_BORDER_COLOR}`,
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
                  Idoneo
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
                  {triagePreview.summary.availableCount}
                </div>
              </div>
            </div>

            {(triagePreview.summary.excludedItems.length > 0 ||
              triagePreview.summary.adaptedItems.length > 0) && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                  gap: '0.75rem',
                }}
              >
                {triagePreview.summary.excludedItems.length > 0 && (
                  <div
                    style={{
                      padding: '0.8rem',
                      borderRadius: '10px',
                      backgroundColor: SURFACE_DARK_BG,
                      border: `1px solid ${ERROR_BORDER_COLOR}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: ERROR_TEXT_SAFE,
                        marginBottom: '0.4rem',
                      }}
                    >
                      Esercizi Esclusi (Blocco Assoluto):
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: '1.1rem',
                        fontSize: '0.76rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem',
                      }}
                    >
                      {triagePreview.summary.excludedItems
                        .slice(0, MAX_TRIAGE_PREVIEW_ITEMS)
                        .map((item) => (
                          <li key={`exc-${item.id}`}>
                            {item.name} — {item.reason}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

                {triagePreview.summary.adaptedItems.length > 0 && (
                  <div
                    style={{
                      padding: '0.8rem',
                      borderRadius: '10px',
                      backgroundColor: SURFACE_DARK_BG,
                      border: `1px solid ${WARNING_BORDER_COLOR}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: WARNING_TEXT_SAFE,
                        marginBottom: '0.4rem',
                      }}
                    >
                      Esercizi Adattati Biomeccanicamente:
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: '1.1rem',
                        fontSize: '0.76rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem',
                      }}
                    >
                      {triagePreview.summary.adaptedItems
                        .slice(0, MAX_TRIAGE_PREVIEW_ITEMS)
                        .map((item) => (
                          <li key={`adp-${item.id}`}>
                            {item.name} — {item.modification}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 0.95rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.82rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.7rem', flexWrap: 'wrap' }}>
          {generatedMacrocycle && showEmbeddedPeriodization && (
            <button
              type="button"
              onClick={() => setActiveSubView('periodization')}
              onFocus={(e) => handleFocus('open-generated', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.6rem 1.1rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === 'open-generated'),
              }}
            >
              Apri Macrociclo Generato
            </button>
          )}

          <button
            type="button"
            disabled={isGenerating || clinicalRoleGuard.requiresClinicalSupervision}
            aria-disabled={isGenerating || clinicalRoleGuard.requiresClinicalSupervision}
            onClick={() => void handleGenerateMacrocycle()}
            onFocus={(e) => handleFocus('generate-macrocycle', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.65rem 1.35rem',
              borderRadius: '10px',
              border: `1px solid ${
                clinicalRoleGuard.requiresClinicalSupervision ? ERROR_BORDER_COLOR : ACCENT_INDIGO
              }`,
              backgroundColor: clinicalRoleGuard.requiresClinicalSupervision
                ? ERROR_SURFACE_BG
                : ACCENT_INDIGO,
              color: clinicalRoleGuard.requiresClinicalSupervision ? ERROR_TEXT_SAFE : '#FFFFFF',
              fontSize: '0.88rem',
              fontWeight: 800,
              cursor: clinicalRoleGuard.requiresClinicalSupervision
                ? 'not-allowed'
                : isGenerating
                  ? 'wait'
                  : 'pointer',
              opacity: isGenerating || clinicalRoleGuard.requiresClinicalSupervision ? 0.68 : 1,
              ...getCommonFocusStyle(focusedControlId === 'generate-macrocycle'),
            }}
          >
            {isGenerating
              ? 'Generazione Macrociclo in corso...'
              : clinicalRoleGuard.requiresClinicalSupervision
                ? 'Blocco Clinico Art. 348 c.p. — Supervisione Richiesta'
                : `Genera Macrociclo ${model} (${durationWeeks} Settimane)`}
          </button>
        </div>
      </div>
    </section>
  );
};

/**
 * Componente pubblico Tier-gated (`requiredTier="tier2"`) per il Triage Anamnestico 119
 * e la Periodizzazione Macrociclo 4-24 settimane (FLOW-3B #09).
 *
 * @param props - Proprieta opzionali del wizard e callback di passaggio alla periodizzazione/player
 * @returns Vista protetta da `FeatureGate` Tier 2 priva di `TierGatedAdBanner`
 */
export const AnamnesticTriageWizard: React.FC<AnamnesticTriageWizardProps> = (props) => {
  return (
    <FeatureGate
      requiredTier="tier2"
      title="Programmazione Clinica (6 Mesi)"
      description="La stratificazione clinica su 119 patologie (Escluso / Adattato / Idoneo) e la programmazione fino a 24 settimane con scarico automatico -40% sono riservate a Piano Pro e Piano Elite."
    >
      <AnamnesticTriageWizardContent {...props} />
    </FeatureGate>
  );
};

export default AnamnesticTriageWizard;
