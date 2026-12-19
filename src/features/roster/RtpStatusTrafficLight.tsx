/**
 * src/features/roster/RtpStatusTrafficLight.tsx
 * Semaforo RTP deterministico a 3 colori mappato dai 4 stati di `AthleticAvailabilityStatus`
 * (`src/types/athlete.ts`):
 * - `fit` -> Verde (Disponibile)
 * - `caution` | `rehab` -> Giallo (Lavoro differenziato / limitazioni ROM)
 * - `injured` -> Rosso (Non disponibile)
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import {
  AVAILABILITY_CAUTION,
  AVAILABILITY_FIT,
  AVAILABILITY_INJURED,
  AVAILABILITY_REHAB,
  type AthleticAvailabilityStatus,
} from '../../types/athlete';
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../../components/common/ui-state-utils';

export type RtpTrafficLightColor = 'green' | 'yellow' | 'red';

export const RTP_GREEN_TEXT = '#34D399';
export const RTP_GREEN_BG = 'rgba(16, 185, 129, 0.14)';
export const RTP_GREEN_BORDER = 'rgba(16, 185, 129, 0.38)';
export const RTP_DOT_DIM_COLOR = 'rgba(255, 255, 255, 0.16)';

export interface RtpTrafficLightDescriptor {
  readonly status: AthleticAvailabilityStatus;
  readonly color: RtpTrafficLightColor;
  readonly colorLabel: 'VERDE' | 'GIALLO' | 'ROSSO';
  readonly operationalLabel: string;
  readonly textColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
}

/**
 * Mapping deterministico dei 4 stati `AthleticAvailabilityStatus` ai 3 colori semaforo RTP.
 *
 * @param status - Stato atletico/riabilitativo canonico dell'atleta
 * @returns Descrittore deterministico colore, label operativa e token contrasto WCAG
 */
export function mapAvailabilityToTrafficLight(
  status: AthleticAvailabilityStatus
): RtpTrafficLightDescriptor {
  switch (status) {
    case AVAILABILITY_FIT:
      return {
        status,
        color: 'green',
        colorLabel: 'VERDE',
        operationalLabel: 'Disponibile',
        textColor: RTP_GREEN_TEXT,
        bgColor: RTP_GREEN_BG,
        borderColor: RTP_GREEN_BORDER,
      };
    case AVAILABILITY_CAUTION:
      return {
        status,
        color: 'yellow',
        colorLabel: 'GIALLO',
        operationalLabel: 'Lavoro differenziato / Cautela',
        textColor: WARNING_TEXT_SAFE,
        bgColor: WARNING_SURFACE_BG,
        borderColor: WARNING_BORDER_COLOR,
      };
    case AVAILABILITY_REHAB:
      return {
        status,
        color: 'yellow',
        colorLabel: 'GIALLO',
        operationalLabel: 'Lavoro differenziato / Limitazioni ROM',
        textColor: WARNING_TEXT_SAFE,
        bgColor: WARNING_SURFACE_BG,
        borderColor: WARNING_BORDER_COLOR,
      };
    case AVAILABILITY_INJURED:
    default:
      return {
        status,
        color: 'red',
        colorLabel: 'ROSSO',
        operationalLabel: 'Non disponibile',
        textColor: ERROR_TEXT_SAFE,
        bgColor: ERROR_SURFACE_BG,
        borderColor: ERROR_BORDER_COLOR,
      };
  }
}

export interface RtpStatusTrafficLightProps {
  /** Stato di disponibilita atletica/clinica da tradurre in semaforo RTP. */
  readonly status: AthleticAvailabilityStatus;
  /** Variante compatta per celle tabellari o estesa per drawer clinico. */
  readonly compact?: boolean;
}

/**
 * Pillola semaforo RTP accessibile (3 indicatori LED + etichetta testuale ad alto contrasto).
 *
 * @param props - Stato atleta e modalita di visualizzazione compatta/estesa
 * @returns Badge semaforo Dark Cockpit senza emoji
 */
export const RtpStatusTrafficLight: React.FC<RtpStatusTrafficLightProps> = ({
  status,
  compact = false,
}) => {
  const descriptor = mapAvailabilityToTrafficLight(status);

  return (
    <span
      role="status"
      aria-label={`Semaforo RTP ${descriptor.colorLabel}: ${descriptor.operationalLabel}`}
      data-rtp-color={descriptor.color}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.45rem',
        padding: compact ? '0.25rem 0.6rem' : '0.35rem 0.75rem',
        borderRadius: '999px',
        backgroundColor: descriptor.bgColor,
        border: `1px solid ${descriptor.borderColor}`,
        color: descriptor.textColor,
        fontSize: compact ? '0.75rem' : '0.8125rem',
        fontWeight: 700,
        maxWidth: '100%',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        boxSizing: 'border-box',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '3px',
          padding: '2px 4px',
          borderRadius: '999px',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          backgroundColor: 'rgba(9, 11, 14, 0.72)',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            backgroundColor: descriptor.color === 'red' ? ERROR_TEXT_SAFE : RTP_DOT_DIM_COLOR,
          }}
        />
        <span
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            backgroundColor: descriptor.color === 'yellow' ? WARNING_TEXT_SAFE : RTP_DOT_DIM_COLOR,
          }}
        />
        <span
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            backgroundColor: descriptor.color === 'green' ? RTP_GREEN_TEXT : RTP_DOT_DIM_COLOR,
          }}
        />
      </span>
      <span>
        {descriptor.colorLabel} — {descriptor.operationalLabel}
      </span>
    </span>
  );
};
