/**
 * src/features/readiness/DualTestingProtocolCard.tsx
 * Comparatore contestuale tra test Mattutino a Digiuno (`morning_fasted`) e
 * Pre-Sessione Acuta (`pre_session_acute`) secondo il Pilastro 2 della Readiness Section.
 *
 * Conforme a Regola 01 (zero emoji, strict TS), Regola 02 (costanti MAIUSCOLE, JSDoc) e Regola 03.
 */

import React from 'react';
import {
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  type PvtBMetrics,
} from '../../types/readiness';
import {
  ACCENT_CYAN,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

export interface DualTestingProtocolCardProps {
  /** Rilevazione mattutina a digiuno (recupero sistemico e debito di sonno). */
  readonly morningFasted: PvtBMetrics | null;
  /** Rilevazione acuta pre-sessione (arousal e prontezza operativa). */
  readonly preSessionAcute: PvtBMetrics | null;
}

/**
 * Renderizza una singola scheda contestuale PVT-B formattando metriche e soglie in unita SI.
 *
 * @param title - Titolo del contesto di test
 * @param subtitle - Significato fisiologico del contesto
 * @param metrics - Oggetto `PvtBMetrics` o null
 * @returns Box descrittivo tabellare
 */
function renderContextColumn(
  title: string,
  subtitle: string,
  metrics: PvtBMetrics | null
): React.ReactNode {
  const medianRt = metrics ? Number(metrics.medianRtMs) : null;
  const invSpeed = metrics ? metrics.meanSpeedInvRt : null;
  const iqrMs = metrics ? Number(metrics.intraIndividualVariabilityMs) : null;

  return (
    <div
      style={{
        flex: '1 1 260px',
        minWidth: 0,
        backgroundColor: SURFACE_SUBTLE_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '8px',
        padding: '0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div>
        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          {title}
        </div>
        <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE, marginTop: '0.15rem' }}>
          {subtitle}
        </div>
      </div>

      {metrics ? (
        <div
          className="t7-tabular"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '0.45rem',
            fontSize: '0.78rem',
          }}
        >
          <div>
            <span style={{ color: TEXT_MUTED_SAFE, display: 'block', fontSize: '0.68rem', textTransform: 'uppercase' }}>
              RT Mediano
            </span>
            <strong style={{ color: ACCENT_CYAN }}>{medianRt} ms</strong>
          </div>
          <div>
            <span style={{ color: TEXT_MUTED_SAFE, display: 'block', fontSize: '0.68rem', textTransform: 'uppercase' }}>
              Velocita 1/RT
            </span>
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{invSpeed?.toFixed(2)} 1/s</strong>
          </div>
          <div>
            <span style={{ color: TEXT_MUTED_SAFE, display: 'block', fontSize: '0.68rem', textTransform: 'uppercase' }}>
              Lapsus (&gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms)
            </span>
            <strong style={{ color: metrics.lapsesCount > 0 ? '#F0B429' : '#16C784' }}>
              {metrics.lapsesCount}
            </strong>
          </div>
          <div>
            <span style={{ color: TEXT_MUTED_SAFE, display: 'block', fontSize: '0.68rem', textTransform: 'uppercase' }}>
              IQR / False (&lt; {Number(PVTB_FALSE_START_THRESHOLD_MS)} ms)
            </span>
            <strong style={{ color: TEXT_SECONDARY_CONTRAST }}>
              {iqrMs} ms / {metrics.falseStartsCount}
            </strong>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: '0.78rem', color: TEXT_MUTED_SAFE }}>
          Nessuna rilevazione registrata per questo contesto.
        </div>
      )}
    </div>
  );
}

/**
 * Scheda di confronto contestuale Mattutino a Digiuno vs Pre-Sessione Acuta.
 *
 * @param props Dati delle due finestre contestuali PVT-B
 * @returns Sezione card accessibile
 */
export const DualTestingProtocolCard: React.FC<DualTestingProtocolCardProps> = ({
  morningFasted,
  preSessionAcute,
}) => {
  const deltaRtMs =
    morningFasted && preSessionAcute
      ? Number(preSessionAcute.medianRtMs) - Number(morningFasted.medianRtMs)
      : null;

  return (
    <section
      aria-label="Segregazione Contestuale Dual Testing Protocol"
      style={{
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '10px',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Dual Testing Protocol (Segregazione Contestuale)
          </h4>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Confronto separato tra stato basale mattutino e attivazione acuta pre-seduta.
          </span>
        </div>

        {deltaRtMs !== null && (
          <span
            className="t7-tabular"
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.25rem 0.6rem',
              borderRadius: '6px',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              color: ACCENT_CYAN,
              whiteSpace: 'nowrap',
            }}
          >
            Delta Pre-Sessione: {deltaRtMs > 0 ? `+${deltaRtMs}` : deltaRtMs} ms
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
        {renderContextColumn(
          'Mattutino a Digiuno',
          'Recupero sistemico, tono SNC e debito di sonno',
          morningFasted
        )}
        {renderContextColumn(
          'Pre-Sessione Acuta',
          'Arousal neuromuscolare prima del lavoro di campo',
          preSessionAcute
        )}
      </div>
    </section>
  );
};
