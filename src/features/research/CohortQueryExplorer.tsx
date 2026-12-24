/**
 * src/features/research/CohortQueryExplorer.tsx
 * Esploratore filtri e anteprima tabellare delle coorti aggregate anonimizzate (TASK-038B).
 * Permette filtraggio per disciplina, fascia d'età e ruolo tattico, visualizzazione dei KPI medi
 * ed esportazione sbloccata in CSV o Excel (.xlsx) priva di dati personali identificativi.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * Regola 05 (Excel sempre modificabile) e Regola 11 (italiano curato, zero gergo interno).
 */

import React from 'react';
import {
  AGE_BAND_LABELS,
  AVAILABILITY_LABELS_IT,
  DISCIPLINE_LABELS,
  MIN_COHORT_K_ANONYMITY,
  ROLE_GROUP_LABELS,
  type ResearchAgeBand,
  type ResearchCohort,
  type ResearchDiscipline,
  type ResearchRoleGroup,
} from '../../services/api/research-hub-client';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';
const COLOR_WARNING = '#F79009';

const DISCIPLINE_OPTIONS: readonly ResearchDiscipline[] = Object.freeze([
  'all',
  'football',
  'basketball',
  'volleyball',
  'athletics',
  'rugby',
]);

const AGE_BAND_OPTIONS: readonly ResearchAgeBand[] = Object.freeze([
  'all',
  'u18',
  '18_23',
  '24_29',
  '30_plus',
]);

const ROLE_GROUP_OPTIONS: readonly ResearchRoleGroup[] = Object.freeze([
  'all',
  'goalkeeper',
  'defender',
  'midfielder',
  'forward',
  'mixed',
]);

export interface CohortQueryExplorerProps {
  /** Filtro disciplina attualmente selezionato. */
  readonly discipline: ResearchDiscipline;
  /** Filtro fascia d'età attualmente selezionato. */
  readonly ageBand: ResearchAgeBand;
  /** Filtro gruppo ruolo tattico attualmente selezionato. */
  readonly roleGroup: ResearchRoleGroup;
  /** Coorte anonimizzata restituita dall'ultima interrogazione. */
  readonly cohort: ResearchCohort | null;
  /** Flag di caricamento in corso. */
  readonly isLoading?: boolean;
  /** Messaggio di stato esportazione (se presente). */
  readonly exportMessage?: string | null;
  /** Callback modifica filtro disciplina. */
  readonly onDisciplineChange: (next: ResearchDiscipline) => void;
  /** Callback modifica filtro fascia d'età. */
  readonly onAgeBandChange: (next: ResearchAgeBand) => void;
  /** Callback modifica filtro ruolo tattico. */
  readonly onRoleGroupChange: (next: ResearchRoleGroup) => void;
  /** Callback di esportazione della coorte aggregata anonimizzata. */
  readonly onExportSeries: (format: 'csv' | 'xlsx') => void;
}

const SELECT_STYLE: React.CSSProperties = {
  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
  width: '100%',
  padding: '0.5rem 0.75rem',
  borderRadius: '10px',
  border: `1px solid ${CARD_BORDER}`,
  backgroundColor: SUBTLE_SURFACE,
  color: TEXT_PRIMARY,
  fontSize: '0.875rem',
};

/**
 * Scheda KPI sintetica per le metriche aggregate di coorte.
 */
const CohortMetricCard: React.FC<{
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly accentColor?: string;
}> = ({ label, value, detail, accentColor = TEXT_PRIMARY }) => (
  <div
    style={{
      backgroundColor: SUBTLE_SURFACE,
      border: `1px solid ${CARD_BORDER}`,
      borderRadius: '12px',
      padding: '0.875rem 1rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.25rem',
    }}
  >
    <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{label}</span>
    <strong style={{ fontSize: '1.25rem', fontWeight: 700, color: accentColor }}>{value}</strong>
    <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{detail}</span>
  </div>
);

/**
 * Renderizza filtri di coorte, KPI aggregati e tabella delle serie anonimizzate.
 */
export const CohortQueryExplorer: React.FC<CohortQueryExplorerProps> = ({
  discipline,
  ageBand,
  roleGroup,
  cohort,
  isLoading = false,
  exportMessage = null,
  onDisciplineChange,
  onAgeBandChange,
  onRoleGroupChange,
  onExportSeries,
}) => {
  const sampleSize = cohort?.sampleSize ?? 0;
  const kSatisfied = cohort?.kAnonymitySatisfied ?? false;
  const hasRows = sampleSize > 0;

  return (
    <section
      aria-labelledby="research-cohort-heading"
      style={{
        backgroundColor: CARD_BG,
        border: `1px solid ${CARD_BORDER}`,
        borderRadius: '16px',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2
            id="research-cohort-heading"
            style={{
              margin: 0,
              fontSize: '1.125rem',
              fontWeight: 600,
              color: TEXT_PRIMARY,
            }}
          >
            Esploratore coorti aggregate
          </h2>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
            Interroga serie longitudinali prive di nome, cognome, data di nascita o società di appartenenza.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            disabled={!hasRows || isLoading}
            onClick={() => onExportSeries('csv')}
            style={{
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${CARD_BORDER}`,
              backgroundColor: SUBTLE_SURFACE,
              color: TEXT_PRIMARY,
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: hasRows && !isLoading ? 'pointer' : 'not-allowed',
              opacity: hasRows ? 1 : 0.55,
            }}
          >
            Esporta CSV
          </button>
          <button
            type="button"
            disabled={!hasRows || isLoading}
            onClick={() => onExportSeries('xlsx')}
            style={{
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_ACCENT}`,
              backgroundColor: 'rgba(94, 106, 210, 0.2)',
              color: TEXT_PRIMARY,
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: hasRows && !isLoading ? 'pointer' : 'not-allowed',
              opacity: hasRows ? 1 : 0.55,
            }}
          >
            Esporta Excel (.xlsx)
          </button>
        </div>
      </div>

      {exportMessage && (
        <div
          role="status"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${COLOR_SUCCESS}`,
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          {exportMessage}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '0.875rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
          <span>Disciplina sportiva</span>
          <select
            value={discipline}
            onChange={(event) => onDisciplineChange(event.target.value as ResearchDiscipline)}
            style={SELECT_STYLE}
          >
            {DISCIPLINE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {DISCIPLINE_LABELS[option]}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
          <span>Fascia d’età</span>
          <select
            value={ageBand}
            onChange={(event) => onAgeBandChange(event.target.value as ResearchAgeBand)}
            style={SELECT_STYLE}
          >
            {AGE_BAND_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {AGE_BAND_LABELS[option]}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
          <span>Gruppo ruolo tattico</span>
          <select
            value={roleGroup}
            onChange={(event) => onRoleGroupChange(event.target.value as ResearchRoleGroup)}
            style={SELECT_STYLE}
          >
            {ROLE_GROUP_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {ROLE_GROUP_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <CohortMetricCard
          label="Numerosità campione"
          value={`${sampleSize}`}
          detail={
            kSatisfied
              ? `Soglia anonimato soddisfatta (>= ${MIN_COHORT_K_ANONYMITY})`
              : `Campione ristretto (< ${MIN_COHORT_K_ANONYMITY} soggetti)`
          }
          accentColor={kSatisfied ? COLOR_SUCCESS : COLOR_WARNING}
        />
        <CohortMetricCard
          label="Velocità di picco media"
          value={cohort && hasRows ? `${cohort.meanPeakVelocityMs.toFixed(2)} m/s` : '—'}
          detail="Media aggregata sulla coorte"
        />
        <CohortMetricCard
          label="Potenza di picco media"
          value={cohort && hasRows ? `${Math.round(cohort.meanPeakPowerW)} W` : '—'}
          detail="Valore meccanico medio"
        />
        <CohortMetricCard
          label="Rapporto carico acuto/cronico"
          value={cohort && hasRows ? cohort.meanAcwr.toFixed(2) : '—'}
          detail="Indicatore ACWR medio"
        />
      </div>

      {isLoading ? (
        <p style={{ margin: 0, fontSize: '0.875rem', color: TEXT_SECONDARY }}>
          Aggiornamento delle serie anonimizzate in corso...
        </p>
      ) : !hasRows ? (
        <div
          style={{
            padding: '1rem',
            borderRadius: '12px',
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${CARD_BORDER}`,
            color: TEXT_SECONDARY,
            fontSize: '0.875rem',
          }}
        >
          Nessun profilo con consenso GDPR attivo corrisponde ai filtri selezionati.
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              minWidth: '720px',
              fontSize: '0.875rem',
            }}
          >
            <thead>
              <tr style={{ borderBottom: `1px solid ${CARD_BORDER}`, textAlign: 'left' }}>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Riferimento anonimo</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Disciplina</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Fascia d’età</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Ruolo</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Disponibilità</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>Massa (kg)</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>Velocità (m/s)</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>Potenza (W)</th>
                <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>ACWR</th>
              </tr>
            </thead>
            <tbody>
              {cohort?.series.map((item, idx) => (
                <tr key={item.pseudonymId} style={{ borderBottom: `1px solid ${CARD_BORDER}` }}>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, fontWeight: 500 }}>
                    Soggetto #{idx + 1}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {DISCIPLINE_LABELS[item.discipline]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {AGE_BAND_LABELS[item.ageBand]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {ROLE_GROUP_LABELS[item.roleGroup]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {AVAILABILITY_LABELS_IT[item.athlete.availabilityStatus]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, textAlign: 'right' }}>
                    {item.athlete.currentWeightKg !== undefined
                      ? Number(item.athlete.currentWeightKg).toFixed(1)
                      : '—'}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, textAlign: 'right' }}>
                    {item.meanPeakVelocityMs.toFixed(2)}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, textAlign: 'right' }}>
                    {Math.round(item.meanPeakPowerW)}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, textAlign: 'right' }}>
                    {item.acwrMean.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
