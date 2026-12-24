/**
 * src/features/research/ResearchHubView.tsx
 * Vista master del modulo accademico Research Hub (M10 — TASK-038B).
 * Esclusivamente accessibile a utenti con ruolo `researcher` sul piano Enterprise e archivio ricerca.
 * Coordina esploratore coorti aggregate, esportazione CSV/Excel sbloccata e gestione consenso GDPR.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * Regola 05 (Excel modificabile) e Regola 11 (italiano curato, zero gergo tecnico o ID esposti).
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { FeatureGate } from '../../components/common';
import { useTier } from '../../hooks/useTier';
import {
  researchHubClient,
  type AcademicAccessLogEntry,
  type GdprConsentRecord,
  type ResearchAgeBand,
  type ResearchCohort,
  type ResearchDiscipline,
  type ResearchRoleGroup,
} from '../../services/api/research-hub-client';
import { unifiedExportService } from '../../services/export';
import { CohortQueryExplorer } from './CohortQueryExplorer';
import { OptInConsentManagerCard } from './OptInConsentManagerCard';

const PAGE_MAX_WIDTH_PX = 1280;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_DANGER = '#F04438';
const ROLE_RESEARCHER = 'researcher';
const DEFAULT_ACTOR_ID = 'researcher-session';

const EXPORT_HEADERS: readonly string[] = Object.freeze([
  'Pseudonimo anonimo',
  'Disciplina',
  'Fascia d’età',
  'Gruppo ruolo',
  'Disponibilità',
  'Massa (kg)',
  'Velocità di picco media (m/s)',
  'Potenza di picco media (W)',
  'ACWR medio',
  'Sessioni analizzate',
]);

export interface ResearchHubViewProps {
  /** Identificativo opzionale dell'operatore di ricerca autenticato. */
  readonly researcherActorId?: string;
}

/**
 * Vista principale del Research Hub (M10) protetta da controllo ruolo ricercatore e piano.
 */
export const ResearchHubView: React.FC<ResearchHubViewProps> = ({
  researcherActorId = DEFAULT_ACTOR_ID,
}) => {
  const { tier, role, dataSilo } = useTier();
  const isAuthorizedResearcher = role === ROLE_RESEARCHER;

  const [discipline, setDiscipline] = useState<ResearchDiscipline>('all');
  const [ageBand, setAgeBand] = useState<ResearchAgeBand>('all');
  const [roleGroup, setRoleGroup] = useState<ResearchRoleGroup>('all');
  const [cohort, setCohort] = useState<ResearchCohort | null>(null);
  const [consentRecords, setConsentRecords] = useState<readonly GdprConsentRecord[]>([]);
  const [accessLogs, setAccessLogs] = useState<readonly AcademicAccessLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isConsentBusy, setIsConsentBusy] = useState<boolean>(false);
  const [pendingSubjectKey, setPendingSubjectKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const accessScope = useMemo(
    () => ({ tier, role, siloPartition: dataSilo }),
    [tier, role, dataSilo]
  );

  const refreshResearchData = useCallback(
    async (
      nextDiscipline: ResearchDiscipline,
      nextAgeBand: ResearchAgeBand,
      nextRoleGroup: ResearchRoleGroup
    ): Promise<void> => {
      if (!isAuthorizedResearcher) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const [cohortResponse, consentsResponse, logsResponse] = await Promise.all([
          researchHubClient.queryCohorts({
            ...accessScope,
            researcherActorId,
            discipline: nextDiscipline,
            ageBand: nextAgeBand,
            roleGroup: nextRoleGroup,
          }),
          researchHubClient.listConsentRecords(accessScope),
          researchHubClient.listAccessLogs(accessScope),
        ]);
        setCohort(cohortResponse.data.cohort);
        setConsentRecords(consentsResponse.data);
        setAccessLogs(logsResponse.data);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Impossibile caricare le coorti anonimizzate in questo momento.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [accessScope, isAuthorizedResearcher, researcherActorId]
  );

  useEffect(() => {
    void refreshResearchData(discipline, ageBand, roleGroup);
  }, [discipline, ageBand, roleGroup, refreshResearchData]);

  const handleToggleConsent = useCallback(
    async (subjectKey: string, nextValue: boolean): Promise<void> => {
      setIsConsentBusy(true);
      setPendingSubjectKey(subjectKey);
      setErrorMessage(null);
      setExportMessage(null);
      try {
        await researchHubClient.updateOptInConsent({
          ...accessScope,
          subjectKey,
          optInResearchWarehouse: nextValue,
        });
        await refreshResearchData(discipline, ageBand, roleGroup);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Impossibile aggiornare il consenso GDPR selezionato.'
        );
      } finally {
        setIsConsentBusy(false);
        setPendingSubjectKey(null);
      }
    },
    [accessScope, discipline, ageBand, roleGroup, refreshResearchData]
  );

  const handleExportSeries = useCallback(
    async (format: 'csv' | 'xlsx'): Promise<void> => {
      if (!cohort || cohort.sampleSize === 0) {
        return;
      }
      setErrorMessage(null);
      setExportMessage(null);
      try {
        const rows = researchHubClient.buildExportRows(cohort);
        const result = await unifiedExportService.export({
          format,
          filename: `coorte_ricerca_${cohort.discipline}_${cohort.ageBand}`,
          tier,
          role,
          siloPartition: dataSilo,
          title: 'Serie aggregate anonimizzate di ricerca',
          subtitle: cohort.label,
          headers: EXPORT_HEADERS,
          rows,
          autoDownload: true,
        });
        const auditRes = await researchHubClient.recordSeriesExport({
          ...accessScope,
          format,
          recordCount: cohort.sampleSize,
          cohortLabel: cohort.label,
        });
        setAccessLogs((prev) => [auditRes.data, ...prev]);
        setExportMessage(
          `File ${format.toUpperCase()} generato con successo (${cohort.sampleSize} profili anonimizzati, ${result.filename}).`
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Impossibile completare l’esportazione delle serie aggregate.'
        );
      }
    },
    [accessScope, cohort, dataSilo, role, tier]
  );

  return (
    <FeatureGate
      moduleId="research_hub"
      requiredTier="tier3"
      featureKey="canAccessResearchWarehouse"
      title="Research Hub riservato ai ricercatori accreditati"
      description="Questo spazio è accessibile esclusivamente con profilo ricercatore accreditato e consenso attivo sui dataset."
    >
      <main
        style={{
          maxWidth: `${PAGE_MAX_WIDTH_PX}px`,
          margin: '0 auto',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            backgroundColor: CARD_BG,
            border: `1px solid ${CARD_BORDER}`,
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: TEXT_PRIMARY }}>
            Research Hub
          </h1>
          <p style={{ margin: 0, fontSize: '0.9375rem', color: TEXT_SECONDARY, maxWidth: '72ch' }}>
            Consultazione di coorti aggregate anonimizzate per università e istituti di ricerca.
            Ogni dataset applica anonimizzazione irreversibile, assenza totale di dati personali
            identificativi e verifica continua del consenso esplicito GDPR.
          </p>
        </header>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.875rem 1rem',
              borderRadius: '12px',
              backgroundColor: 'rgba(240, 68, 56, 0.14)',
              border: `1px solid ${COLOR_DANGER}`,
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <CohortQueryExplorer
          discipline={discipline}
          ageBand={ageBand}
          roleGroup={roleGroup}
          cohort={cohort}
          isLoading={isLoading}
          exportMessage={exportMessage}
          onDisciplineChange={setDiscipline}
          onAgeBandChange={setAgeBand}
          onRoleGroupChange={setRoleGroup}
          onExportSeries={(format) => {
            void handleExportSeries(format);
          }}
        />

        <OptInConsentManagerCard
          consentRecords={consentRecords}
          accessLogs={accessLogs}
          isBusy={isConsentBusy}
          pendingSubjectKey={pendingSubjectKey}
          onToggleConsent={(subjectKey, nextValue) => {
            void handleToggleConsent(subjectKey, nextValue);
          }}
        />
      </main>
    </FeatureGate>
  );
};
