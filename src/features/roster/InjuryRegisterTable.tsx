/**
 * src/features/roster/InjuryRegisterTable.tsx
 * Registro Infortuni e Storico Lesioni per atleta (TASK-014):
 * - Visualizzazione cronologica eventi lesivi (`InjuryRecord[]`) riservata allo staff sanitario
 * - Registrazione nuovo evento clinico tramite callback verso `RosterEmrClient`
 * - Triage & Blocco Carichi Ad Alto Impatto delegato a `useEngineApi().analyzeClinicalRisk`
 *   (`POST /api/v1/clinical/triage-impact` — ZERO import diretti di `risk-analyzer.ts` per ADR-01)
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState } from 'react';
import type { DataSiloPartition } from '../../types/tier';
import type { ClinicalRiskResponse } from '../../services/api/contracts';
import { useEngineApi } from '../../services/api/useEngineApi';
import type {
  CreateInjuryEventRequest,
  InjuryRecord,
  InjuryRecordStatus,
} from '../../services/api/roster-emr-client';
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
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  extractSafeErrorMessage,
} from '../../components/common/ui-state-utils';
import { formatItalianDate } from './role-labels';

export const DEFAULT_INJURY_STATUS: InjuryRecordStatus = 'rehab';

const INJURY_STATUS_LABELS: Readonly<Record<InjuryRecordStatus, string>> = Object.freeze({
  active: 'Acuto / Fermo',
  rehab: 'Riabilitazione',
  resolved: 'Risolto',
});

const RISK_LEVEL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  low: 'Basso',
  moderate: 'Moderato',
  high: 'Elevato',
  critical: 'Critico',
});

export interface InjuryRegisterTableProps {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
  readonly injuries: readonly InjuryRecord[];
  readonly isSubmitting?: boolean;
  readonly onAddInjury?: (request: CreateInjuryEventRequest) => void | Promise<unknown>;
}

/**
 * Tabella Registro Infortuni con inserimento lesioni e triage carichi via `apiClient` (`useEngineApi`).
 *
 * @param props - Storico lesioni, partizione Silo e callback inserimento
 * @returns Vista Registro Infortuni e pannello triage API Gateway
 */
export const InjuryRegisterTable: React.FC<InjuryRegisterTableProps> = ({
  athleteId,
  siloPartition,
  injuries,
  isSubmitting = false,
  onAddInjury,
}) => {
  const { analyzeClinicalRisk } = useEngineApi();

  const [injuryType, setInjuryType] = useState<string>('');
  const [anatomicalSite, setAnatomicalSite] = useState<string>('');
  const [eventDateIso, setEventDateIso] = useState<string>('2026-12-08');
  const [diagnosisSummary, setDiagnosisSummary] = useState<string>('');
  const [therapyPlan, setTherapyPlan] = useState<string>('');
  const [conditionId, setConditionId] = useState<string>('patellar_tendinopathy');
  const [status, setStatus] = useState<InjuryRecordStatus>(DEFAULT_INJURY_STATUS);

  const [triageLoading, setTriageLoading] = useState<boolean>(false);
  const [triageResult, setTriageResult] = useState<ClinicalRiskResponse | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const activeConditionIds = useMemo(() => {
    const ids = injuries
      .filter((item) => item.status !== 'resolved' && item.conditionId)
      .map((item) => item.conditionId as string);
    if (ids.length > 0) {
      return Array.from(new Set(ids));
    }
    return conditionId.trim() ? [conditionId.trim()] : [];
  }, [conditionId, injuries]);

  const handleRunClinicalTriage = async (): Promise<void> => {
    setTriageLoading(true);
    setLocalError(null);
    try {
      const response = await analyzeClinicalRisk({
        athleteId,
        selectedConditionIds: activeConditionIds,
        siloPartition,
      });
      setTriageResult(response.data);
    } catch (error) {
      setLocalError(
        extractSafeErrorMessage(error, 'Impossibile eseguire il triage clinico via API.')
      );
    } finally {
      setTriageLoading(false);
    }
  };

  const handleSubmitInjury = async (): Promise<void> => {
    if (!onAddInjury) {
      return;
    }
    if (!injuryType.trim() || !anatomicalSite.trim() || !diagnosisSummary.trim()) {
      setLocalError('Compilare tipo lesione, sede anatomica e sintesi diagnostica.');
      return;
    }
    setLocalError(null);
    await onAddInjury({
      athleteId,
      injuryType: injuryType.trim(),
      anatomicalSite: anatomicalSite.trim(),
      eventDateIso,
      diagnosisSummary: diagnosisSummary.trim(),
      therapyPlan: therapyPlan.trim(),
      conditionId: conditionId.trim() || undefined,
      status,
    });
    setInjuryType('');
    setAnatomicalSite('');
    setDiagnosisSummary('');
    setTherapyPlan('');
  };

  return (
    <section
      aria-label="Registro Infortuni e Triage Clinico API"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
        }}
      >
        <strong style={{ fontSize: '0.9rem', color: TEXT_PRIMARY_CONTRAST }}>
          Registro Infortuni & Storico Lesioni ({injuries.length})
        </strong>
        <button
          type="button"
          disabled={triageLoading}
          onClick={() => {
            void handleRunClinicalTriage();
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            backgroundColor: 'rgba(56, 189, 248, 0.14)',
            color: ACCENT_CYAN,
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: triageLoading ? 'wait' : 'pointer',
          }}
        >
          {triageLoading
            ? 'Analisi carichi in corso...'
            : 'Esegui Analisi Carichi Sicuri'}
        </button>
      </div>

      {triageResult && (
        <div
          style={{
            padding: '0.8rem 0.9rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ color: ACCENT_CYAN, fontWeight: 700 }}>
            Esito Analisi Clinica: Rischio {RISK_LEVEL_LABELS[triageResult.riskProfile.level] ?? triageResult.riskProfile.level} (Indice{' '}
            {triageResult.riskProfile.score})
          </div>
          <div style={{ color: TEXT_SECONDARY_CONTRAST }}>
            Esercizi sicuri: {triageResult.classifiedExercises.available.length} | Adattati/Cautela:{' '}
            {triageResult.classifiedExercises.adapted.length} | Esclusi/Bloccati:{' '}
            {triageResult.classifiedExercises.excluded.length}
          </div>
        </div>
      )}

      <div
        style={{
          overflowX: 'auto',
          borderRadius: '10px',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          backgroundColor: SURFACE_DARK_BG,
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`, textAlign: 'left' }}>
              <th style={{ padding: '0.55rem' }}>Data</th>
              <th style={{ padding: '0.55rem' }}>Lesione / Sede</th>
              <th style={{ padding: '0.55rem' }}>Diagnosi Clinica</th>
              <th style={{ padding: '0.55rem' }}>Terapia & Note</th>
              <th style={{ padding: '0.55rem' }}>Stato</th>
            </tr>
          </thead>
          <tbody>
            {injuries.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Nessun evento lesivo registrato in archivio.
                </td>
              </tr>
            ) : (
              injuries.map((injury) => (
                <tr key={injury.id} style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <td style={{ padding: '0.5rem 0.55rem', whiteSpace: 'nowrap' }}>
                    {formatItalianDate(injury.eventDateIso)}
                  </td>
                  <td style={{ padding: '0.5rem 0.55rem' }}>
                    <div style={{ fontWeight: 600 }}>{injury.injuryType}</div>
                    <div style={{ color: TEXT_SECONDARY_CONTRAST }}>{injury.anatomicalSite}</div>
                  </td>
                  <td style={{ padding: '0.5rem 0.55rem' }}>{injury.diagnosisSummary}</td>
                  <td style={{ padding: '0.5rem 0.55rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {injury.therapyPlan}
                  </td>
                  <td style={{ padding: '0.5rem 0.55rem', fontWeight: 700 }}>
                    {INJURY_STATUS_LABELS[injury.status] ?? injury.status}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {onAddInjury && (
        <div
          style={{
            padding: '0.85rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <strong style={{ fontSize: '0.825rem' }}>Registra Nuovo Evento Infortunio</strong>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '0.5rem',
            }}
          >
            <input
              type="text"
              value={injuryType}
              placeholder="Tipo lesione"
              aria-label="Tipo lesione"
              onChange={(event) => setInjuryType(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
            <input
              type="text"
              value={anatomicalSite}
              placeholder="Sede anatomica"
              aria-label="Sede anatomica"
              onChange={(event) => setAnatomicalSite(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
            <input
              type="date"
              value={eventDateIso}
              aria-label="Data evento lesivo"
              onChange={(event) => setEventDateIso(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
            <select
              value={status}
              aria-label="Stato evento lesivo"
              onChange={(event) => setStatus(event.target.value as InjuryRecordStatus)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <option value="active">Acuto / Fermo</option>
              <option value="rehab">Riabilitazione</option>
              <option value="resolved">Risolto</option>
            </select>
            <input
              type="text"
              value={diagnosisSummary}
              placeholder="Diagnosi medica sintetica"
              aria-label="Diagnosi medica sintetica"
              onChange={(event) => setDiagnosisSummary(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
            <input
              type="text"
              value={therapyPlan}
              placeholder="Terapia / Protocollo"
              aria-label="Terapia e protocollo"
              onChange={(event) => setTherapyPlan(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
            <input
              type="text"
              value={conditionId}
              placeholder="Condizione clinica (es. tendinopatia rotulea)"
              aria-label="Condizione clinica associata"
              onChange={(event) => setConditionId(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                void handleSubmitInjury();
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 1rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: ACCENT_INDIGO,
                color: TEXT_PRIMARY_CONTRAST,
                fontWeight: 600,
                cursor: isSubmitting ? 'wait' : 'pointer',
              }}
            >
              {isSubmitting ? 'Registrazione...' : 'Salva Evento in Cartella EMR'}
            </button>
          </div>
        </div>
      )}

      {localError && (
        <div
          role="alert"
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.825rem',
          }}
        >
          {localError}
        </div>
      )}
    </section>
  );
};
