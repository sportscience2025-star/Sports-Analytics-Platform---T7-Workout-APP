/**
 * src/features/research/OptInConsentManagerCard.tsx
 * Scheda di gestione del consenso esplicito GDPR per l'archivio di ricerca anonimizzato (TASK-038B).
 * Consente l'abilitazione o la revoca immediata (`optInResearchWarehouse`, disabilitato di default)
 * e mostra il registro cronologico immutabile delle consultazioni, esportazioni e revoche.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React from 'react';
import {
  AGE_BAND_LABELS,
  CONSENT_ACTION_LABELS_IT,
  DISCIPLINE_LABELS,
  ROLE_GROUP_LABELS,
  type AcademicAccessAction,
  type AcademicAccessLogEntry,
  type GdprConsentRecord,
} from '../../services/api/research-hub-client';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_SUCCESS = '#12B76A';
const COLOR_DANGER = '#F04438';
const COLOR_INFO = '#38BDF8';
const COLOR_MUTED = '#7A8599';
const MAX_AUDIT_ROWS = 12;

const AUDIT_ACTION_LABELS: Readonly<Record<AcademicAccessAction, string>> = Object.freeze({
  COHORT_QUERY: 'Consultazione coorte',
  SERIES_EXPORT: 'Esportazione serie',
  CONSENT_GRANTED: 'Consenso attivato',
  CONSENT_REVOKED: 'Consenso revocato',
});

export interface OptInConsentManagerCardProps {
  /** Elenco dei record di consenso senza dati anagrafici identificativi. */
  readonly consentRecords: readonly GdprConsentRecord[];
  /** Registro immutabile delle interrogazioni, esportazioni e variazioni di consenso. */
  readonly accessLogs: readonly AcademicAccessLogEntry[];
  /** Stato di caricamento/aggiornamento della mutazione consenso. */
  readonly isBusy?: boolean;
  /** Chiave del profilo attualmente in aggiornamento. */
  readonly pendingSubjectKey?: string | null;
  /** Callback invocata per abilitare o revocare il consenso GDPR di un profilo. */
  readonly onToggleConsent: (subjectKey: string, nextValue: boolean) => void;
}

/**
 * Formatta un timestamp ISO in data e ora leggibili in italiano.
 * @param isoTimestamp Stringa ISO 8601
 * @returns Data formattata in formato `it-IT`
 */
function formatItalianTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return parsed.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Renderizza la scheda di controllo del consenso GDPR e il registro accessi immutabile.
 */
export const OptInConsentManagerCard: React.FC<OptInConsentManagerCardProps> = ({
  consentRecords,
  accessLogs,
  isBusy = false,
  pendingSubjectKey = null,
  onToggleConsent,
}) => {
  const activeCount = consentRecords.filter((item) => item.optInResearchWarehouse).length;
  const visibleLogs = accessLogs.slice(0, MAX_AUDIT_ROWS);

  return (
    <section
      aria-labelledby="research-consent-heading"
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
            id="research-consent-heading"
            style={{
              margin: 0,
              fontSize: '1.125rem',
              fontWeight: 600,
              color: TEXT_PRIMARY,
            }}
          >
            Consenso GDPR e revoca immediata
          </h2>
          <p
            style={{
              margin: '0.35rem 0 0',
              fontSize: '0.875rem',
              color: TEXT_SECONDARY,
              maxWidth: '64ch',
            }}
          >
            L’inclusione nell’archivio di ricerca è disattivata per impostazione predefinita.
            Solo i profili con consenso esplicito attivo vengono trasformati in forma anonima
            e inclusi nelle statistiche aggregate; la revoca esclude immediatamente il profilo.
          </p>
        </div>

        <div
          title="Numero di profili attualmente autorizzati rispetto al totale dei profili gestiti"
          style={{
            padding: '0.5rem 0.875rem',
            borderRadius: '999px',
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${CARD_BORDER}`,
            fontSize: '0.8125rem',
            fontWeight: 600,
            color: COLOR_INFO,
            whiteSpace: 'nowrap',
          }}
        >
          {activeCount} / {consentRecords.length} consensi attivi
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            minWidth: '640px',
            fontSize: '0.875rem',
          }}
        >
          <thead>
            <tr style={{ borderBottom: `1px solid ${CARD_BORDER}`, textAlign: 'left' }}>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Profilo</th>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Disciplina</th>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Fascia d’età</th>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Ruolo</th>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Stato consenso</th>
              <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>
                Azione
              </th>
            </tr>
          </thead>
          <tbody>
            {consentRecords.map((record) => {
              const isRowPending = isBusy && pendingSubjectKey === record.subjectKey;
              const isGranted = record.optInResearchWarehouse;
              const statusColor = isGranted
                ? COLOR_SUCCESS
                : record.lastAction === 'REVOKED'
                  ? COLOR_DANGER
                  : COLOR_MUTED;

              return (
                <tr
                  key={record.subjectKey}
                  style={{ borderBottom: `1px solid ${CARD_BORDER}` }}
                >
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, fontWeight: 500 }}>
                    {record.displayLabel}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {DISCIPLINE_LABELS[record.discipline]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {AGE_BAND_LABELS[record.ageBand]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                    {ROLE_GROUP_LABELS[record.roleGroup]}
                  </td>
                  <td style={{ padding: '0.75rem 0.5rem' }}>
                    <span
                      title={`Ultimo aggiornamento: ${formatItalianTimestamp(record.updatedAt)}`}
                      style={{
                        display: 'inline-block',
                        padding: '0.25rem 0.625rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: statusColor,
                        border: `1px solid ${statusColor}`,
                      }}
                    >
                      {CONSENT_ACTION_LABELS_IT[record.lastAction]}
                    </span>
                  </td>
                  <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onToggleConsent(record.subjectKey, !isGranted)}
                      style={{
                        minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                        minWidth: '176px',
                        padding: '0.5rem 0.875rem',
                        borderRadius: '10px',
                        border: `1px solid ${isGranted ? COLOR_DANGER : COLOR_SUCCESS}`,
                        backgroundColor: isGranted
                          ? 'rgba(240, 68, 56, 0.14)'
                          : 'rgba(18, 183, 106, 0.14)',
                        color: TEXT_PRIMARY,
                        fontSize: '0.8125rem',
                        fontWeight: 600,
                        cursor: isBusy ? 'wait' : 'pointer',
                      }}
                    >
                      {isRowPending
                        ? 'Aggiornamento...'
                        : isGranted
                          ? 'Revoca consenso GDPR'
                          : 'Abilita consenso'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h3
          style={{
            margin: 0,
            fontSize: '0.9375rem',
            fontWeight: 600,
            color: TEXT_PRIMARY,
          }}
        >
          Registro accessi e variazioni di consenso
        </h3>
        {visibleLogs.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.875rem', color: TEXT_SECONDARY }}>
            Nessuna operazione registrata nella sessione corrente.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                minWidth: '580px',
                fontSize: '0.8125rem',
              }}
            >
              <thead>
                <tr style={{ borderBottom: `1px solid ${CARD_BORDER}`, textAlign: 'left' }}>
                  <th style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Data e ora</th>
                  <th style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Operazione</th>
                  <th style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Dettaglio</th>
                  <th style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>
                    Record
                  </th>
                  <th style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>
                    Verifica privacy
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleLogs.map((entry) => (
                  <tr
                    key={entry.logId}
                    style={{ borderBottom: `1px solid ${CARD_BORDER}` }}
                  >
                    <td style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY, whiteSpace: 'nowrap' }}>
                      {formatItalianTimestamp(entry.timestamp)}
                    </td>
                    <td style={{ padding: '0.625rem 0.5rem', color: TEXT_PRIMARY, fontWeight: 500 }}>
                      {AUDIT_ACTION_LABELS[entry.action]}
                    </td>
                    <td style={{ padding: '0.625rem 0.5rem', color: TEXT_SECONDARY }}>
                      {entry.summary}
                    </td>
                    <td style={{ padding: '0.625rem 0.5rem', color: TEXT_PRIMARY, textAlign: 'right' }}>
                      {entry.recordCount}
                    </td>
                    <td style={{ padding: '0.625rem 0.5rem', color: COLOR_SUCCESS, textAlign: 'right', fontWeight: 600 }}>
                      Nessun dato personale
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
