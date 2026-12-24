/**
 * src/features/sources/CebmQualityBadges.tsx
 * Indicatori visivi di qualità accademica:
 * - Livello di evidenza Oxford CEBM convertito in scala romana (I-V) con tooltip esplicativo.
 * - Quartile bibliometrico ISI JCR (Q1-Q4) visualizzato esclusivamente se proveniente da dataset certificato.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 04: Rigore scientifico CEBM distinto dai piani commerciali.
 * - Regola 11: Italiano corretto con accenti, nessun ID tecnico esposto.
 */

import React from 'react';
import type { CebmEvidenceLevel, JcrQuartile } from '../../types/sources';
import {
  isVerifiedJcrQuartile,
  mapCebmToRomanLevel,
  type CebmRomanLevel,
} from '../../services/api/elite-sources-client';

export interface CebmQualityBadgesProps {
  /** Livello di evidenza metodologica Oxford CEBM (1a..5). */
  readonly cebmLevel?: CebmEvidenceLevel;
  /** Quartile JCR certificato (Q1..Q4). Se assente o non verificato, il badge viene omesso. */
  readonly jcrQuartile?: JcrQuartile;
  /** Variante compatta per card elenco e bollettino. */
  readonly compact?: boolean;
}

interface BadgePalette {
  readonly bg: string;
  readonly color: string;
  readonly border: string;
}

const CEBM_PALETTE: Readonly<Record<CebmRomanLevel, BadgePalette>> = Object.freeze({
  I: {
    bg: 'rgba(16, 185, 129, 0.16)',
    color: '#34d399',
    border: 'rgba(16, 185, 129, 0.42)',
  },
  II: {
    bg: 'rgba(56, 189, 248, 0.16)',
    color: '#38bdf8',
    border: 'rgba(56, 189, 248, 0.42)',
  },
  III: {
    bg: 'rgba(99, 102, 241, 0.16)',
    color: '#a5b4fc',
    border: 'rgba(99, 102, 241, 0.42)',
  },
  IV: {
    bg: 'rgba(245, 158, 11, 0.16)',
    color: '#fbbf24',
    border: 'rgba(245, 158, 11, 0.42)',
  },
  V: {
    bg: 'rgba(148, 163, 184, 0.16)',
    color: '#cbd5e1',
    border: 'rgba(148, 163, 184, 0.4)',
  },
});

const JCR_PALETTE: Readonly<Record<JcrQuartile, BadgePalette>> = Object.freeze({
  Q1: {
    bg: 'rgba(234, 179, 8, 0.16)',
    color: '#fde047',
    border: 'rgba(234, 179, 8, 0.42)',
  },
  Q2: {
    bg: 'rgba(16, 185, 129, 0.14)',
    color: '#6ee7b7',
    border: 'rgba(16, 185, 129, 0.36)',
  },
  Q3: {
    bg: 'rgba(56, 189, 248, 0.14)',
    color: '#7dd3fc',
    border: 'rgba(56, 189, 248, 0.36)',
  },
  Q4: {
    bg: 'rgba(148, 163, 184, 0.14)',
    color: '#cbd5e1',
    border: 'rgba(148, 163, 184, 0.36)',
  },
});

/**
 * Renderizza i badge di qualità scientifica Oxford CEBM (I-V) e, solo se certificato, ISI JCR (Q1-Q4).
 *
 * @param props - Livello CEBM, quartile JCR certificato e modalità compatta
 * @returns Gruppo di badge accessibili oppure `null` se nessun indicatore è disponibile
 */
export const CebmQualityBadges: React.FC<CebmQualityBadgesProps> = ({
  cebmLevel,
  jcrQuartile,
  compact = false,
}) => {
  const cebmDescriptor = mapCebmToRomanLevel(cebmLevel);
  const hasVerifiedJcr = isVerifiedJcrQuartile(jcrQuartile);

  if (!cebmDescriptor && !hasVerifiedJcr) {
    return null;
  }

  const padding = compact ? '0.15rem 0.45rem' : '0.22rem 0.55rem';
  const fontSize = compact ? '0.68rem' : '0.72rem';

  return (
    <span
      role="group"
      aria-label="Indicatori di qualità scientifica"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.35rem',
        maxWidth: '100%',
      }}
    >
      {cebmDescriptor && (
        <span
          title={`Livello di evidenza Oxford ${cebmDescriptor.label} (${cebmDescriptor.rawLevel}): ${cebmDescriptor.description}`}
          style={{
            fontSize,
            fontWeight: 700,
            lineHeight: 1.2,
            padding,
            borderRadius: '0.25rem',
            background: CEBM_PALETTE[cebmDescriptor.romanLevel].bg,
            color: CEBM_PALETTE[cebmDescriptor.romanLevel].color,
            border: `1px solid ${CEBM_PALETTE[cebmDescriptor.romanLevel].border}`,
            whiteSpace: 'nowrap',
          }}
        >
          {cebmDescriptor.label}
        </span>
      )}

      {hasVerifiedJcr && jcrQuartile && (
        <span
          title={`Quartile bibliometrico certificato della rivista: ${jcrQuartile}`}
          style={{
            fontSize,
            fontWeight: 700,
            lineHeight: 1.2,
            padding,
            borderRadius: '0.25rem',
            background: JCR_PALETTE[jcrQuartile].bg,
            color: JCR_PALETTE[jcrQuartile].color,
            border: `1px solid ${JCR_PALETTE[jcrQuartile].border}`,
            whiteSpace: 'nowrap',
          }}
        >
          {`JCR ${jcrQuartile}`}
        </span>
      )}
    </span>
  );
};
