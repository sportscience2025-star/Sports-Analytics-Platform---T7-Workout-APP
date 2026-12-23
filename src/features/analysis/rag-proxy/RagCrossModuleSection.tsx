/**
 * src/features/analysis/rag-proxy/RagCrossModuleSection.tsx
 * Scopo: Sezioni 3 e 4 dell'enclave RAG per aggiornamento riferimenti stagionali e salvataggio clip nell'archivio esercizi del club.
 * Usato da: `RoleBasedRagProxyPanel.tsx`.
 * Dipende da: `ui-state-utils`, `role-based-rag-client`, `number-format`, `rag-proxy-constants.ts`.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
} from '../../../components/common/ui-state-utils';
import type {
  ClubVaultSaveResponse,
  SeasonalBaselineMetricKey,
  SeasonalBaselineSyncResponse,
} from '../../../services/api/role-based-rag-client';
import { formatNumericValue } from '../../../utils/number-format';
import { BASELINE_METRIC_OPTIONS } from './rag-proxy-constants';

export interface RagCrossModuleSectionProps {
  readonly baselineMetricKey: SeasonalBaselineMetricKey;
  readonly onBaselineMetricKeyChange: (value: SeasonalBaselineMetricKey) => void;
  readonly baselineValue: number;
  readonly onBaselineValueChange: (value: number) => void;
  readonly baselineResult: SeasonalBaselineSyncResponse | null;
  readonly onSyncBaseline: () => Promise<void>;
  readonly vaultTitle: string;
  readonly onVaultTitleChange: (value: string) => void;
  readonly vaultCorrectionNote: string;
  readonly onVaultCorrectionNoteChange: (value: string) => void;
  readonly vaultResult: ClubVaultSaveResponse | null;
  readonly bridgeError: string | null;
  readonly onSaveVaultClip: () => Promise<void>;
}

/**
 * Griglia di ponti cross-modulo verso Programmazione (riferimenti stagionali) e Archivio esercizi del club.
 *
 * @param props Stato baseline/vault, esiti e callback di sincronizzazione
 * @returns Elemento React sezioni 3 e 4
 */
export function RagCrossModuleSection({
  baselineMetricKey,
  onBaselineMetricKeyChange,
  baselineValue,
  onBaselineValueChange,
  baselineResult,
  onSyncBaseline,
  vaultTitle,
  onVaultTitleChange,
  vaultCorrectionNote,
  onVaultCorrectionNoteChange,
  vaultResult,
  bridgeError,
  onSaveVaultClip,
}: RagCrossModuleSectionProps): React.ReactElement {
  return (
    <section
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
        gap: '1rem',
      }}
    >
      <div
        style={{
          background: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '14px',
          padding: '1.1rem 1.2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          3. Aggiornamento riferimenti stagionali per Programmazione
        </h4>
        <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_MUTED_SAFE }}>
          Aggiorna in modo controllato i valori di riferimento stagionali separati dalla prontezza giornaliera, con filtraggio automatico dei valori anomali.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          <select
            aria-label="Metrica di riferimento stagionale"
            value={baselineMetricKey}
            onChange={(e) => onBaselineMetricKeyChange(e.target.value as SeasonalBaselineMetricKey)}
            style={{
              flex: '1 1 180px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0.45rem 0.7rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {BASELINE_METRIC_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} ({item.unit})
              </option>
            ))}
          </select>

          <input
            type="number"
            aria-label="Valore di riferimento stagionale"
            step="0.01"
            value={baselineValue}
            onChange={(e) => onBaselineValueChange(Number(e.target.value) || 0)}
            style={{
              width: '105px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0.45rem 0.7rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => void onSyncBaseline()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 0.95rem',
            borderRadius: '8px',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            background: 'rgba(16, 185, 129, 0.14)',
            color: '#34d399',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Aggiorna riferimento stagionale
        </button>

        {baselineResult && (
          <div role="status" style={{ fontSize: '0.8rem', color: '#34d399' }}>
            Riferimento aggiornato alla versione {formatNumericValue(baselineResult.baselineVersion, 0)}:{' '}
            {formatNumericValue(baselineResult.acceptedValue, 3)} {baselineResult.unit}.
          </div>
        )}
      </div>

      <div
        style={{
          background: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '14px',
          padding: '1.1rem 1.2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          4. Salvataggio clip con correzioni in Archivio esercizi del club
        </h4>

        <input
          type="text"
          value={vaultTitle}
          onChange={(e) => onVaultTitleChange(e.target.value)}
          aria-label="Titolo esercizio per l'archivio esercizi del club"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            boxSizing: 'border-box',
            padding: '0.45rem 0.75rem',
            borderRadius: '8px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        />

        <input
          type="text"
          value={vaultCorrectionNote}
          onChange={(e) => onVaultCorrectionNoteChange(e.target.value)}
          aria-label="Nota correttiva trascritta"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            boxSizing: 'border-box',
            padding: '0.45rem 0.75rem',
            borderRadius: '8px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        />

        <button
          type="button"
          onClick={() => void onSaveVaultClip()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 0.95rem',
            borderRadius: '8px',
            border: `1px solid ${ACCENT_CYAN}`,
            background: 'rgba(56, 189, 248, 0.12)',
            color: ACCENT_CYAN,
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Salva clip nell&apos;Archivio esercizi del club
        </button>

        {vaultResult && (
          <div role="status" style={{ fontSize: '0.8rem', color: ACCENT_CYAN }}>
            Clip salvata nell&apos;Archivio esercizi del club.
          </div>
        )}

        {bridgeError && (
          <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
            {bridgeError}
          </div>
        )}
      </div>
    </section>
  );
}
