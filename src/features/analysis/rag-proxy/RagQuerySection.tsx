/**
 * src/features/analysis/rag-proxy/RagQuerySection.tsx
 * Scopo: Sezione 2 dell'enclave RAG per interrogazione filtrata per ruolo e verifica deterministica conflitti scheda/referto.
 * Usato da: `RoleBasedRagProxyPanel.tsx`.
 * Dipende da: `ui-state-utils`, `role-based-rag-client`, `tier`, `number-format`, `ConflictAlertBanner`.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../../components/common/ui-state-utils';
import type {
  RagConflictAlert,
  RagQueryVerifyResponse,
  RagTargetLanguage,
  VerifyWorkoutPlanResponse,
} from '../../../services/api/role-based-rag-client';
import type { UserRole } from '../../../types/tier';
import { formatNumericValue } from '../../../utils/number-format';
import { ConflictAlertBanner } from '../ConflictAlertBanner';

export interface RagQuerySectionProps {
  readonly athleteDisplayName: string;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly queryText: string;
  readonly onQueryTextChange: (value: string) => void;
  readonly proposedExerciseName: string;
  readonly onProposedExerciseNameChange: (value: string) => void;
  readonly proposedEccentricLoadKg: number;
  readonly onProposedEccentricLoadKgChange: (value: number) => void;
  readonly targetLanguage: RagTargetLanguage;
  readonly onTargetLanguageChange: (value: RagTargetLanguage) => void;
  readonly enableCoachStyleCloning: boolean;
  readonly onEnableCoachStyleCloningChange: (value: boolean) => void;
  readonly isQuerying: boolean;
  readonly ragError: string | null;
  readonly activeConflict: RagConflictAlert | null;
  readonly ragResponse: RagQueryVerifyResponse | null;
  readonly planCheckResponse: VerifyWorkoutPlanResponse | null;
  readonly onRunRagQuery: () => Promise<void>;
  readonly onVerifyWorkoutPlan: () => Promise<void>;
}

/**
 * Form di interrogazione archivio riservato e banner esito verifica conflitti.
 *
 * @param props Parametri query, esercizio proposto, esiti server e callback
 * @returns Elemento React sezione 2
 */
export function RagQuerySection({
  athleteDisplayName,
  role,
  hasClinicalLicense,
  queryText,
  onQueryTextChange,
  proposedExerciseName,
  onProposedExerciseNameChange,
  proposedEccentricLoadKg,
  onProposedEccentricLoadKgChange,
  targetLanguage,
  onTargetLanguageChange,
  enableCoachStyleCloning,
  onEnableCoachStyleCloningChange,
  isQuerying,
  ragError,
  activeConflict,
  ragResponse,
  planCheckResponse,
  onRunRagQuery,
  onVerifyWorkoutPlan,
}: RagQuerySectionProps): React.ReactElement {
  return (
    <section
      style={{
        background: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '14px',
        padding: '1.15rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
        2. Interrogazione archivio e controllo conflitti scheda/referto
      </h4>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
        Domanda sui documenti dell&apos;atleta
        <textarea
          value={queryText}
          onChange={(e) => onQueryTextChange(e.target.value)}
          rows={2}
          aria-label="Richiesta sui documenti riservati dell'atleta"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '0.65rem 0.85rem',
            borderRadius: '8px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
          }}
        />
      </label>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Esercizio proposto
          <input
            type="text"
            aria-label="Esercizio proposto"
            value={proposedExerciseName}
            onChange={(e) => onProposedExerciseNameChange(e.target.value)}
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
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Carico eccentrico proposto (kg)
          <input
            type="number"
            aria-label="Carico eccentrico proposto in chilogrammi"
            min={0}
            max={400}
            step={5}
            value={proposedEccentricLoadKg}
            onChange={(e) => onProposedEccentricLoadKgChange(Number(e.target.value) || 0)}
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
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Lingua Output Staff/Atleta
          <select
            aria-label="Lingua della risposta"
            value={targetLanguage}
            onChange={(e) => onTargetLanguageChange(e.target.value as RagTargetLanguage)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0.45rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            <option value="it">Italiano (IT)</option>
            <option value="en">English (EN)</option>
            <option value="es">Español (ES)</option>
            <option value="fr">Français (FR)</option>
          </select>
        </label>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            fontSize: '0.82rem',
            color: TEXT_PRIMARY_CONTRAST,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={enableCoachStyleCloning}
            onChange={(e) => onEnableCoachStyleCloningChange(e.target.checked)}
            style={{ width: '18px', height: '18px' }}
          />
          Adatta allo stile dell&apos;allenatore
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button
          type="button"
          disabled={isQuerying}
          onClick={() => void onRunRagQuery()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 1.05rem',
            borderRadius: '8px',
            border: 'none',
            background: ACCENT_CYAN,
            color: '#090b0e',
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {isQuerying ? 'Verifica in corso...' : 'Interroga archivio e verifica'}
        </button>

        <button
          type="button"
          disabled={isQuerying}
          onClick={() => void onVerifyWorkoutPlan()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 1.05rem',
            borderRadius: '8px',
            border: '1px solid rgba(251, 191, 36, 0.45)',
            background: 'rgba(251, 191, 36, 0.12)',
            color: '#fbbf24',
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Verifica conflitto scheda
        </button>
      </div>

      {ragError && (
        <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
          {ragError}
        </div>
      )}

      {activeConflict && activeConflict.hasConflict ? (
        <ConflictAlertBanner
          conflict={activeConflict}
          athleteName={athleteDisplayName}
          roleOverride={role}
          hasClinicalLicenseOverride={hasClinicalLicense}
        />
      ) : (
        (ragResponse || planCheckResponse) && (
          <div
            role="status"
            style={{
              background: SURFACE_SUBTLE_BG,
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '10px',
              padding: '0.85rem 1rem',
              fontSize: '0.84rem',
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            <strong>Verifica superata:</strong>{' '}
            {ragResponse?.answer ??
              `Scheda validata rispetto a ${formatNumericValue(planCheckResponse?.checkedRulesCount ?? 1, 0)} regole attive senza conflitti clinici.`}
          </div>
        )
      )}
    </section>
  );
}
