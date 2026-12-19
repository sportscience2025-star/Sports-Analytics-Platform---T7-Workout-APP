/**
 * src/features/readiness/DualTestingProtocolCard.tsx
 * Comparatore contestuale del Protocollo Dual-Testing (Pilastro 2):
 * confronta il Test Mattutino a Digiuno con il Test Pre-Sessione Acuta mostrando
 * delta RT mediano, delta velocità reciproca (1/RT), delta lapsus (> 355 ms)
 * e sintesi operativa in italiano corretto.
 *
 * Conforme ad ADR-01, Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano corretto con accenti, target >= 44px, zero termini interni).
 */

import React, { useCallback, useState } from 'react';
import {
  PVTB_LAPSE_THRESHOLD_MS,
  type PvtBMetrics,
  type TestingContext,
} from '../../types/readiness';
import {
  compareDualTestingProtocols,
  type DualTestingComparison,
} from '../../services/api/readiness-client';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
} from '../../components/common/ui-state-utils';

// ============================================================================
// COSTANTI GRAFICHE & FORMATTAZIONE DUAL-TESTING (REGOLA 02)
// ============================================================================

export const DUAL_CARD_RADIUS_PX = 16;
const DELTA_SIGN_PLUS = '+';

export interface DualTestingProtocolCardProps {
  /** Metriche del test mattutino a digiuno. */
  readonly morningMetrics?: PvtBMetrics;
  /** Metriche del test pre-sessione acuta. */
  readonly preSessionMetrics?: PvtBMetrics;
  /** Confronto già calcolato lato server (opzionale). */
  readonly comparison?: DualTestingComparison | null;
  /** Callback opzionale per avviare una nuova prova PVT-B con contesto preselezionato. */
  readonly onLaunchPvtTest?: (context: TestingContext) => void;
}

/**
 * Formatta un delta numerico con segno esplicito `+` o `-`.
 *
 * @param value - Differenza numerica
 * @param decimals - Numero di cifre decimali
 * @param unit - Unità opzionale da appendere
 * @returns Stringa leggibile con segno esplicito
 */
function formatSignedDelta(value: number, decimals: number, unit: string): string {
  if (!Number.isFinite(value)) {
    return 'N/D';
  }
  const prefix = value > 0 ? DELTA_SIGN_PLUS : '';
  const suffix = unit.length > 0 ? ` ${unit}` : '';
  return `${prefix}${value.toFixed(decimals)}${suffix}`;
}

/**
 * Card di confronto contestuale tra Test Mattutino a Digiuno e Test Pre-Sessione Acuta.
 *
 * @param props - Metriche mattutine/pre-sessione, confronto opzionale e handler avvio test
 * @returns Pannello Dark Cockpit con delta metrici e interpretazione operativa
 */
export const DualTestingProtocolCard: React.FC<DualTestingProtocolCardProps> = ({
  morningMetrics,
  preSessionMetrics,
  comparison: providedComparison,
  onLaunchPvtTest,
}) => {
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const computedComparison: DualTestingComparison | null =
    providedComparison ??
    (morningMetrics && preSessionMetrics
      ? compareDualTestingProtocols(morningMetrics, preSessionMetrics)
      : null);

  const hasDrop = computedComparison?.acuteNeuralDropDetected === true;
  const statusAccent = hasDrop ? WARNING_TEXT_SAFE : SUCCESS_TEXT_SAFE;
  const statusBg = hasDrop ? WARNING_SURFACE_BG : SUCCESS_SURFACE_BG;
  const statusBorder = hasDrop ? WARNING_BORDER_COLOR : SUCCESS_BORDER_COLOR;

  return (
    <section
      aria-label="Confronto protocollo doppio test mattutino e pre-sessione"
      style={{
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: `${DUAL_CARD_RADIUS_PX}px`,
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.95rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <h3
            style={{
              margin: 0,
              fontSize: '1.02rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Protocollo Doppio Test: Mattutino vs Pre-Sessione
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            Isolamento tra fatica cronica basale al risveglio e calo acuto di reattività prima del campo.
          </p>
        </div>

        {computedComparison && (
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              padding: '0.28rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: statusBg,
              border: `1px solid ${statusBorder}`,
              color: statusAccent,
            }}
          >
            {hasDrop ? 'Calo Neurale Acuto' : 'Reattività Allineata'}
          </span>
        )}
      </div>

      {/* Griglia comparativa Mattutino vs Pre-Sessione */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.75rem',
        }}
      >
        {/* Colonna 1: Test Mattutino a Digiuno */}
        <div
          style={{
            padding: '0.9rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: ACCENT_CYAN }}>
              Test Mattutino a Digiuno
            </span>
            {morningMetrics && (
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: morningMetrics.isTestValid ? SUCCESS_TEXT_SAFE : ERROR_TEXT_SAFE,
                }}
              >
                {morningMetrics.isTestValid ? 'Valido' : 'Non valido'}
              </span>
            )}
          </div>

          {morningMetrics ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.5rem',
                fontSize: '0.8rem',
              }}
            >
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>Mediana RT</div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {Number(morningMetrics.medianRtMs).toFixed(1)} ms
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Velocità (1/RT)
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {morningMetrics.meanSpeedInvRt.toFixed(2)} 1/s
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Lapsus (&gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms)
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {morningMetrics.lapsesCount}
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Variabilità
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {Number(morningMetrics.intraIndividualVariabilityMs).toFixed(1)} ms
                </div>
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
              Nessuna prova mattutina registrata oggi.
            </p>
          )}

          {onLaunchPvtTest && (
            <button
              type="button"
              onClick={() => onLaunchPvtTest('morning_fasted')}
              onFocus={(e) => handleFocus('launch-morning', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                border: `1px solid ${INFO_BORDER_COLOR}`,
                backgroundColor: INFO_SURFACE_BG,
                color: ACCENT_CYAN,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                marginTop: 'auto',
                ...getCommonFocusStyle(focusedId === 'launch-morning'),
              }}
            >
              Esegui Test Mattutino
            </button>
          )}
        </div>

        {/* Colonna 2: Test Pre-Sessione Acuta */}
        <div
          style={{
            padding: '0.9rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              Test Pre-Sessione Acuta
            </span>
            {preSessionMetrics && (
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: preSessionMetrics.isTestValid
                    ? SUCCESS_TEXT_SAFE
                    : ERROR_TEXT_SAFE,
                }}
              >
                {preSessionMetrics.isTestValid ? 'Valido' : 'Non valido'}
              </span>
            )}
          </div>

          {preSessionMetrics ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.5rem',
                fontSize: '0.8rem',
              }}
            >
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>Mediana RT</div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {Number(preSessionMetrics.medianRtMs).toFixed(1)} ms
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Velocità (1/RT)
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {preSessionMetrics.meanSpeedInvRt.toFixed(2)} 1/s
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Lapsus (&gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms)
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {preSessionMetrics.lapsesCount}
                </div>
              </div>
              <div>
                <div style={{ color: TEXT_MUTED_SAFE, fontSize: '0.72rem' }}>
                  Variabilità
                </div>
                <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {Number(preSessionMetrics.intraIndividualVariabilityMs).toFixed(1)} ms
                </div>
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
              Nessuna prova pre-sessione registrata oggi.
            </p>
          )}

          {onLaunchPvtTest && (
            <button
              type="button"
              onClick={() => onLaunchPvtTest('pre_session_acute')}
              onFocus={(e) => handleFocus('launch-presession', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                marginTop: 'auto',
                ...getCommonFocusStyle(focusedId === 'launch-presession'),
              }}
            >
              Esegui Test Pre-Sessione
            </button>
          )}
        </div>
      </div>

      {/* Delta contestuale e interpretazione operativa */}
      {computedComparison && (
        <div
          style={{
            padding: '0.85rem 0.95rem',
            borderRadius: '12px',
            backgroundColor: hasDrop ? ERROR_SURFACE_BG : SURFACE_SUBTLE_BG,
            border: `1px solid ${hasDrop ? ERROR_BORDER_COLOR : SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '0.6rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>Delta Mediana RT</div>
              <div
                style={{
                  fontSize: '0.94rem',
                  fontWeight: 800,
                  color:
                    computedComparison.deltaMedianRtMs > 20
                      ? WARNING_TEXT_SAFE
                      : TEXT_PRIMARY_CONTRAST,
                }}
              >
                {formatSignedDelta(computedComparison.deltaMedianRtMs, 1, 'ms')}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
                Delta Velocità (1/RT)
              </div>
              <div
                style={{
                  fontSize: '0.94rem',
                  fontWeight: 800,
                  color:
                    computedComparison.deltaMeanSpeedInvRt < -0.2
                      ? WARNING_TEXT_SAFE
                      : TEXT_PRIMARY_CONTRAST,
                }}
              >
                {formatSignedDelta(computedComparison.deltaMeanSpeedInvRt, 2, '1/s')}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
                Delta Lapsus (&gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms)
              </div>
              <div
                style={{
                  fontSize: '0.94rem',
                  fontWeight: 800,
                  color:
                    computedComparison.deltaLapsesCount > 0
                      ? ERROR_TEXT_SAFE
                      : TEXT_PRIMARY_CONTRAST,
                }}
              >
                {formatSignedDelta(computedComparison.deltaLapsesCount, 0, '')}
              </div>
            </div>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_PRIMARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            {computedComparison.interpretationSummary}
          </p>
        </div>
      )}
    </section>
  );
};

export default DualTestingProtocolCard;
