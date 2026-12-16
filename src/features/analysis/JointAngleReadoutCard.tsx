/**
 * src/features/analysis/JointAngleReadoutCard.tsx
 * Card di lettura goniometrica deterministica in sola lettura (FLOW-4A #04 - Tier 1).
 * Mostra l'angolo articolare calcolato in gradi sessagesimali (font tabulare), il riferimento
 * della convenzione complementare, lo stato di validita geometrica e lo storico opzionale Silo 1.
 *
 * Conforme ad ADR-01 (zero AI/RAG/BLE), ADR-03 (gradi ° senza NaN/undefined) e Regole 01/02/03.
 */

import React from 'react';
import { formatAngle } from '../../utils/number-format';
import {
  convertAngleConvention,
  type AngleConvention,
  type JointPresetMeta,
  type SavedAngleMeasurement,
  type TrigonometricAngleResult,
} from './TrigonometricAngleEngine';

// ============================================================================
// COSTANTI DI STILE & PRECISIONE READOUT (REGOLA 02)
// ============================================================================

export const ANGLE_READOUT_DECIMALS = 1;
const MIN_TOUCH_TARGET_PX = 44;
const COORDINATE_DISPLAY_DECIMALS = 3;
const COMPLEMENT_CONVENTION: Record<AngleConvention, AngleConvention> = {
  INCLUDED_ANGLE: 'FLEXION_COMPLEMENT',
  FLEXION_COMPLEMENT: 'INCLUDED_ANGLE',
};

const CONVENTION_LABEL: Record<AngleConvention, string> = {
  INCLUDED_ANGLE: 'Angolo Interno',
  FLEXION_COMPLEMENT: 'Flessione Complementare',
};

export interface JointAngleReadoutCardProps {
  /** Metadati anatomici del distretto articolare selezionato */
  readonly jointMeta: JointPresetMeta;
  /** Convenzione goniometrica attiva */
  readonly convention: AngleConvention;
  /** Risultato del motore trigonometrico 2D oppure null se i 3 marker non sono completi */
  readonly angleResult: TrigonometricAngleResult | null;
  /** Numero di marker posizionati sul viewport (0..3) */
  readonly placedPointsCount: number;
  /** Storico locale salvato su Silo 1 Consumer */
  readonly savedMeasurements: readonly SavedAngleMeasurement[];
  /** Callback di salvataggio opzionale su Silo 1 Consumer */
  readonly onSaveMeasurement?: () => void;
  /** Callback di eliminazione singola riga dallo storico Silo 1 */
  readonly onDeleteMeasurement?: (recordId: string) => void;
  /** Indica se un salvataggio asincrono su IndexedDB e in corso */
  readonly isSaving?: boolean;
}

/**
 * Icona SVG lineare di goniometro per intestazione readout.
 */
function GoniometerBadgeIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20,19 5,19 15,5" />
      <path d="M10.5 11.5 A 7 7 0 0 1 13 19" />
    </svg>
  );
}

/**
 * Icona SVG lineare di cestino per rimozione voce dallo storico.
 */
function TrashIcon(): React.ReactElement {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

/**
 * Formatta un timestamp ISO in ora locale compatta senza mai generare eccezioni o "undefined".
 *
 * @param isoTimestamp Timestamp ISO 8601 salvato
 * @returns Stringa data/ora leggibile oppure "--"
 */
function formatSavedTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '--';
  }
  return parsed.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Card Dark Cockpit in sola lettura per i risultati trigonometrici 2D e storico Silo 1.
 *
 * @param props Proprieta del componente readout
 * @returns Elemento React con KPI angolare, banner errori e storico locale
 */
export function JointAngleReadoutCard(props: JointAngleReadoutCardProps): React.ReactElement {
  const {
    jointMeta,
    convention,
    angleResult,
    placedPointsCount,
    savedMeasurements,
    onSaveMeasurement,
    onDeleteMeasurement,
    isSaving = false,
  } = props;

  const isAngleValid = angleResult !== null && angleResult.isValid;
  const primaryAngleText = isAngleValid
    ? formatAngle(angleResult.displayAngleDeg, ANGLE_READOUT_DECIMALS)
    : formatAngle(null, ANGLE_READOUT_DECIMALS);

  const secondaryConvention = COMPLEMENT_CONVENTION[convention];
  const secondaryAngleDeg = isAngleValid
    ? convertAngleConvention(angleResult.includedAngleDeg, secondaryConvention)
    : null;
  const secondaryAngleText = formatAngle(secondaryAngleDeg, ANGLE_READOUT_DECIMALS);

  const canSave = isAngleValid && typeof onSaveMeasurement === 'function' && !isSaving;

  return (
    <section
      aria-label="Readout goniometro deterministico"
      style={{
        backgroundColor: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.85rem',
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        color: '#f8fafc',
      }}
    >
      {/* Intestazione Readout */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.7rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: '#fbbf24',
            }}
          >
            <GoniometerBadgeIcon />
            <span>LETTURA GONIOMETRICA 2D</span>
          </div>
          <h3 style={{ margin: '0.25rem 0 0', fontSize: '1.1rem', fontWeight: 700, color: '#f8fafc' }}>
            {jointMeta.label}
          </h3>
        </div>

        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '0.25rem 0.6rem',
            borderRadius: '999px',
            backgroundColor: 'rgba(56, 189, 248, 0.12)',
            color: '#38bdf8',
            border: '1px solid rgba(56, 189, 248, 0.28)',
          }}
        >
          {CONVENTION_LABEL[convention]}
        </span>
      </div>

      {/* Valore Angolare Primario & Riferimento Complementare */}
      <div
        style={{
          backgroundColor: '#020408',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span
            data-testid="goniometer-primary-angle"
            style={{
              fontSize: '2.35rem',
              fontWeight: 800,
              lineHeight: 1.05,
              color: isAngleValid ? '#fbbf24' : '#64748b',
              fontVariantNumeric: 'tabular-nums',
              fontFeatureSettings: '"tnum" 1',
            }}
          >
            {primaryAngleText}
          </span>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              fontSize: '0.78rem',
              color: '#94a3b8',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>{`${CONVENTION_LABEL[secondaryConvention]}: ${secondaryAngleText}`}</span>
            <span>{`Marker posizionati: ${placedPointsCount} / 3`}</span>
          </div>
        </div>

        {isAngleValid ? (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              fontSize: '0.74rem',
              color: '#94a3b8',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              paddingTop: '0.5rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>
              {angleResult.aspectCorrected
                ? 'Proporzione media isotropica attiva'
                : 'Proporzione neutra 1:1'}
            </span>
            <span>
              {`Segmenti norm.: ${angleResult.segmentLengths.proximalToVertex.toFixed(
                COORDINATE_DISPLAY_DECIMALS
              )} / ${angleResult.segmentLengths.vertexToDistal.toFixed(COORDINATE_DISPLAY_DECIMALS)}`}
            </span>
          </div>
        ) : null}
      </div>

      {/* Stato Errore Geometrico o Istruzione Marker */}
      {angleResult && !angleResult.isValid ? (
        <div
          role="alert"
          style={{
            backgroundColor: 'rgba(244, 63, 94, 0.12)',
            border: '1px solid rgba(244, 63, 94, 0.35)',
            borderRadius: '0.6rem',
            padding: '0.75rem 0.9rem',
            fontSize: '0.82rem',
            color: '#fda4af',
          }}
        >
          {angleResult.message}
        </div>
      ) : null}

      {/* Riferimenti Anatomici dei 3 Marker */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: '0.4rem',
          backgroundColor: '#0b0e14',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          borderRadius: '0.6rem',
          padding: '0.75rem',
          fontSize: '0.78rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span style={{ color: '#38bdf8', fontWeight: 700 }}>1. Prossimale</span>
          <span style={{ color: '#cbd5e1', textAlign: 'right' }}>{jointMeta.proximalLabel}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span style={{ color: '#fbbf24', fontWeight: 700 }}>2. Vertice</span>
          <span style={{ color: '#cbd5e1', textAlign: 'right' }}>{jointMeta.vertexLabel}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span style={{ color: '#38bdf8', fontWeight: 700 }}>3. Distale</span>
          <span style={{ color: '#cbd5e1', textAlign: 'right' }}>{jointMeta.distalLabel}</span>
        </div>
      </div>

      {/* Azione Salvataggio Opzionale Silo 1 */}
      {onSaveMeasurement ? (
        <button
          type="button"
          onClick={onSaveMeasurement}
          disabled={!canSave}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.6rem 1rem',
            borderRadius: '0.6rem',
            border: 'none',
            backgroundColor: canSave ? '#fbbf24' : '#1e293b',
            color: canSave ? '#0b0e14' : '#64748b',
            fontSize: '0.86rem',
            fontWeight: 700,
            cursor: canSave ? 'pointer' : 'not-allowed',
          }}
        >
          {isSaving ? 'Salvataggio coordinate...' : 'Salva Misurazione nello Storico (Silo 1)'}
        </button>
      ) : null}

      {/* Informativa Isolamento Deterministico Tier 1 */}
      <p
        style={{
          margin: 0,
          fontSize: '0.74rem',
          lineHeight: 1.45,
          color: '#94a3b8',
          borderLeft: '2px solid #34d399',
          paddingLeft: '0.65rem',
        }}
      >
        Calcolo geometrico 2D deterministico sul piano dell&apos;immagine. Zero AI, zero RAG, zero
        wearable BLE, nessuna correlazione con la programmazione o con il catalogo esercizi.
      </p>

      {/* Storico Locale Silo 1 in Sola Lettura */}
      {savedMeasurements.length > 0 ? (
        <div
          style={{
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            paddingTop: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#94a3b8',
              }}
            >
              Storico Locale Silo 1 ({savedMeasurements.length})
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '220px', overflowY: 'auto' }}>
            {savedMeasurements.map((record) => (
              <div
                key={record.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.65rem',
                  backgroundColor: '#0b0e14',
                  border: '1px solid #1e293b',
                  borderRadius: '0.55rem',
                  padding: '0.5rem 0.7rem',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', minWidth: 0 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f8fafc' }}>
                    {record.jointLabel}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                    {`${CONVENTION_LABEL[record.convention]} · ${
                      record.frameIndex !== null ? `Frame ${record.frameIndex}` : 'Fermo immagine'
                    } · ${formatSavedTimestamp(record.savedAt)}`}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                  <span
                    style={{
                      fontSize: '0.95rem',
                      fontWeight: 800,
                      color: '#fbbf24',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatAngle(record.displayAngleDeg, ANGLE_READOUT_DECIMALS)}
                  </span>

                  {onDeleteMeasurement ? (
                    <button
                      type="button"
                      aria-label={`Elimina misurazione ${record.jointLabel}`}
                      onClick={() => onDeleteMeasurement(record.id)}
                      style={{
                        minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '0.45rem',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        backgroundColor: '#1e293b',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                      }}
                    >
                      <TrashIcon />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default JointAngleReadoutCard;
