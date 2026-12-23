/**
 * src/features/programming/anamnestic-triage/useAnamnesticTriageState.ts
 * Scopo: Hook di stato, triage reattivo sulle 119 patologie, guardia Art. 348 c.p. e generazione macrociclo.
 * Usato da: ../AnamnesticTriageWizard.tsx.
 * Dipende da: React, allConditions, useAthleteContext, useTier, useEngineApi, anamnestic-periodization-client, ./triageConstants.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClinicalCategory, ClinicalCondition } from '../../../types/clinical';
import { TIER_LEVEL_CONSUMER, isOrthopedicRehabClinician } from '../../../types/tier';
import { allConditions } from '../../../data/conditions';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../../hooks/useDismissiblePopover';
import { useEngineApi } from '../../../services/api/useEngineApi';
import type {
  AnamnesticTriageResponse,
  MacrocycleTier2Response,
  Tier2PeriodizationModel,
} from '../../../services/api/contracts';
import {
  evaluateClinicalRoleGuard,
  generateTier2Macrocycle,
  resolveTier2EffectiveSilo,
  runAnamnesticTriage119,
  validateAndClampTier2Weeks,
} from '../../../services/api/anamnestic-periodization-client';
import type { ClinicalRedFlagPayload } from '../../../components/common/ClinicalRedFlagAlert';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import {
  CATEGORY_DISPLAY_LABELS,
  DEFAULT_ATHLETE_ID_FALLBACK,
  DEFAULT_ATHLETE_NAME_FALLBACK,
  DEFAULT_DAYS_PER_WEEK,
  DEFAULT_MACROCYCLE_WEEKS,
  DEFAULT_SPORT_VALUE,
  ROLE_DISPLAY_LABELS,
} from './triageConstants';

export interface UseAnamnesticTriageStateParams {
  /** Eventuale macrociclo iniziale da ripristinare. */
  readonly initialMacrocycle: MacrocycleTier2Response | null;
  /** Mostra automaticamente la periodizzazione dopo la generazione. */
  readonly showEmbeddedPeriodization: boolean;
  /** Callback notificata alla generazione o aggiornamento del macrociclo. */
  readonly onMacrocycleGenerated?: (response: MacrocycleTier2Response) => void;
}

/**
 * Gestisce stato del form anamnestico, filtro patologie, triage reattivo e generazione macrociclo.
 *
 * @param params - Macrociclo iniziale, flag vista integrata e callback esterna
 * @returns Stato derivato e handler per AnamnesticTriageWizard
 */
export function useAnamnesticTriageState({
  initialMacrocycle,
  showEmbeddedPeriodization,
  onMacrocycleGenerated,
}: UseAnamnesticTriageStateParams) {
  const { selectedAthlete, athleteFullName, isInjuredOrRehab } = useAthleteContext();
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const { adapter } = useEngineApi();

  const resolvedAthleteId = selectedAthlete?.id ?? DEFAULT_ATHLETE_ID_FALLBACK;
  const resolvedAthleteName = sanitizeDisplayText(athleteFullName, DEFAULT_ATHLETE_NAME_FALLBACK);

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
    if (resolvedAthleteId === lastAthleteIdRef.current) return;
    lastAthleteIdRef.current = resolvedAthleteId;
    setInjuryHistoryNotes('');
    setSelectedConditionIds([]);
    setPatientType(isInjuredOrRehab ? 'Clinico' : 'Atleta');
    setTriagePreview(null);
    setGeneratedMacrocycle(null);
    setActiveSubView('wizard');
    setErrorMessage(null);
  }, [resolvedAthleteId, isInjuredOrRehab]);

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedControlId(id);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const availableCategories = useMemo<readonly ClinicalCategory[]>(() => {
    const set = new Set<ClinicalCategory>();
    for (const cond of allConditions) set.add(cond.category);
    return Array.from(set);
  }, []);

  const selectedConditions = useMemo<readonly ClinicalCondition[]>(() => {
    const idSet = new Set(selectedConditionIds);
    return allConditions.filter((cond) => idSet.has(cond.id));
  }, [selectedConditionIds]);

  const filteredConditions = useMemo<readonly ClinicalCondition[]>(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return allConditions.filter((cond) => {
      if (categoryFilter !== 'ALL' && cond.category !== categoryFilter) return false;
      if (normalizedSearch.length === 0) return true;
      const haystack = `${cond.id} ${cond.name} ${cond.nameEn ?? ''} ${cond.description} ${cond.category}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [categoryFilter, searchQuery]);

  const clinicalRoleGuard = useMemo(
    () => evaluateClinicalRoleGuard(role, hasClinicalLicense, selectedConditions),
    [role, hasClinicalLicense, selectedConditions]
  );

  // Triage reattivo sulle 119 patologie tramite T7EngineAdapter
  useEffect(() => {
    if (tier === TIER_LEVEL_CONSUMER) return;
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
        if (!cancelled) setTriagePreview(result);
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Errore durante il triage anamnestico 119.'
          );
        }
      } finally {
        if (!cancelled) setIsTriaging(false);
      }
    };
    void executePreviewTriage();
    return () => {
      cancelled = true;
    };
  }, [tier, dataSilo, adapter, resolvedAthleteId, selectedConditionIds, injuryHistoryNotes, role, hasClinicalLicense]);

  const toggleCondition = useCallback((conditionId: string): void => {
    setSelectedConditionIds((prev) =>
      prev.includes(conditionId)
        ? prev.filter((id) => id !== conditionId)
        : [...prev, conditionId]
    );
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
      onMacrocycleGenerated?.(response);
      if (showEmbeddedPeriodization) setActiveSubView('periodization');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Errore durante la generazione del macrociclo anamnestico.'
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
    const restrictedItems = selectedConditions.filter(
      (c) => c.category === 'neurologiche' || c.category === 'sistemiche' || c.category === 'post_chirurgiche'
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
  }, [clinicalRoleGuard, selectedConditions, resolvedAthleteName, injuryHistoryNotes, role, hasClinicalLicense]);

  const handleMacrocycleUpdated = useCallback(
    (updated: MacrocycleTier2Response): void => {
      setGeneratedMacrocycle(updated);
      onMacrocycleGenerated?.(updated);
    },
    [onMacrocycleGenerated]
  );

  return {
    role,
    roleLabel: ROLE_DISPLAY_LABELS[role] ?? 'Staff Tecnico',
    hasClinicalLicense,
    resolvedAthleteName,
    totalConditionsCount: allConditions.length,
    injuryHistoryNotes,
    setInjuryHistoryNotes,
    patientType,
    setPatientType,
    level,
    setLevel,
    goal,
    setGoal,
    sport,
    setSport,
    daysPerWeek,
    setDaysPerWeek,
    durationWeeks,
    setDurationWeeks,
    model,
    setModel,
    selectedConditionIds,
    clearConditions: () => setSelectedConditionIds([]),
    categoryFilter,
    setCategoryFilter,
    searchQuery,
    setSearchQuery,
    availableCategories,
    filteredConditions,
    clinicalRoleGuard,
    redFlagPayload,
    triagePreview,
    isTriaging,
    isGenerating,
    errorMessage,
    generatedMacrocycle,
    activeSubView,
    setActiveSubView,
    focusedControlId,
    handleFocus,
    handleBlur,
    toggleCondition,
    handleGenerateMacrocycle,
    handleMacrocycleUpdated,
  };
}
