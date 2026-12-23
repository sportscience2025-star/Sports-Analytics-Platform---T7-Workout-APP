/**
 * src/features/programming/anamnestic-triage/TriageClassificationSummary.tsx
 * Scopo: Riepilogo classificatore ternario (Escluso / Adattato / Idoneo), errori e pulsante di generazione macrociclo.
 * Usato da: AnamnesticTriageWizard.tsx.
 * Dipende da: React, ../../../services/api/contracts, ui-state-utils, ./triageConstants.
 */

import React from 'react';
import type {
  AnamnesticTriageResponse,
  Tier2PeriodizationModel,
} from '../../../services/api/contracts';
import {
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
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
} from '../../../components/common/ui-state-utils';
import {
  MAX_TRIAGE_PREVIEW_ITEMS,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  WIZARD_RADIUS_PX,
} from './triageConstants';

export interface TriageClassificationSummaryProps {
  /** Anteprima del triage anamnestico sulle patologie selezionate. */
  readonly triagePreview: AnamnesticTriageResponse | null;
  /** True durante il calcolo reattivo del triage. */
  readonly isTriaging: boolean;
  /** True durante la generazione del macrociclo. */
  readonly isGenerating: boolean;
  /** True se la guardia Art. 348 c.p. blocca la generazione. */
  readonly requiresClinicalSupervision: boolean;
  /** Messaggio di errore (se presente). */
  readonly errorMessage: string | null;
  /** True se è già disponibile un macrociclo da riaprire. */
  readonly hasGeneratedMacrocycle: boolean;
  /** Modello di periodizzazione selezionato. */
  readonly model: Tier2PeriodizationModel;
  /** Durata macrociclo in settimane. */
  readonly durationWeeks: number;
  /** ID del controllo focalizzato da tastiera. */
  readonly focusedControlId: string | null;
  /** Callback per riaprire il macrociclo generato. */
  readonly onOpenGenerated: () => void;
  /** Callback per generare il macrociclo. */
  readonly onGenerate: () => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza lo step 3 del wizard: bucket Escluso/Adattato/Idoneo, liste anteprima e CTA di generazione.
 *
 * @param props - Risultato triage, stato generazione, guardia clinica e callback
 * @returns Card JSX riassuntiva della classificazione esercizi
 */
export const TriageClassificationSummary: React.FC<TriageClassificationSummaryProps> = ({
  triagePreview,
  isTriaging,
  isGenerating,
  requiresClinicalSupervision,
  errorMessage,
  hasGeneratedMacrocycle,
  model,
  durationWeeks,
  focusedControlId,
  onOpenGenerated,
  onGenerate,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <div
      style={{
        padding: '1.25rem',
        borderRadius: `${WIZARD_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          3. Classificazione Sicurezza Esercizi (Escluso / Adattato / Idoneo)
        </h3>
        <span style={{ fontSize: '0.76rem', color: TEXT_MUTED_SAFE }}>
          {isTriaging ? 'Aggiornamento valutazione clinica...' : 'Valutazione clinica aggiornata'}
        </span>
      </div>

      {triagePreview && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: '0.7rem' }}>
            <div data-triage-bucket="EXCLUDED" style={{ padding: '0.8rem', borderRadius: '12px', backgroundColor: ERROR_SURFACE_BG, border: `1px solid ${ERROR_BORDER_COLOR}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: ERROR_TEXT_SAFE }}>Escluso (Vietati)</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>{triagePreview.summary.excludedCount}</div>
            </div>

            <div data-triage-bucket="ADAPTED" style={{ padding: '0.8rem', borderRadius: '12px', backgroundColor: WARNING_SURFACE_BG, border: `1px solid ${WARNING_BORDER_COLOR}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>Adattato</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>{triagePreview.summary.adaptedCount}</div>
            </div>

            <div data-triage-bucket="AVAILABLE" style={{ padding: '0.8rem', borderRadius: '12px', backgroundColor: SUCCESS_SURFACE_BG, border: `1px solid ${SUCCESS_BORDER_COLOR}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>Idoneo</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>{triagePreview.summary.availableCount}</div>
            </div>
          </div>

          {(triagePreview.summary.excludedItems.length > 0 || triagePreview.summary.adaptedItems.length > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '0.75rem' }}>
              {triagePreview.summary.excludedItems.length > 0 && (
                <div style={{ padding: '0.8rem', borderRadius: '10px', backgroundColor: SURFACE_DARK_BG, border: `1px solid ${ERROR_BORDER_COLOR}` }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: ERROR_TEXT_SAFE, marginBottom: '0.4rem' }}>
                    Esercizi Esclusi (Blocco Assoluto):
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.76rem', color: TEXT_SECONDARY_CONTRAST, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    {triagePreview.summary.excludedItems.slice(0, MAX_TRIAGE_PREVIEW_ITEMS).map((item) => (
                      <li key={`exc-${item.id}`}>{item.name} — {item.reason}</li>
                    ))}
                  </ul>
                </div>
              )}

              {triagePreview.summary.adaptedItems.length > 0 && (
                <div style={{ padding: '0.8rem', borderRadius: '10px', backgroundColor: SURFACE_DARK_BG, border: `1px solid ${WARNING_BORDER_COLOR}` }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: WARNING_TEXT_SAFE, marginBottom: '0.4rem' }}>
                    Esercizi Adattati Biomeccanicamente:
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.76rem', color: TEXT_SECONDARY_CONTRAST, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    {triagePreview.summary.adaptedItems.slice(0, MAX_TRIAGE_PREVIEW_ITEMS).map((item) => (
                      <li key={`adp-${item.id}`}>{item.name} — {item.modification}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 0.95rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.82rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.7rem', flexWrap: 'wrap' }}>
        {hasGeneratedMacrocycle && (
          <button
            type="button"
            onClick={onOpenGenerated}
            onFocus={(e) => onControlFocus('open-generated', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.6rem 1.1rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedControlId === 'open-generated'),
            }}
          >
            Apri Macrociclo Generato
          </button>
        )}

        <button
          type="button"
          disabled={isGenerating || requiresClinicalSupervision}
          aria-disabled={isGenerating || requiresClinicalSupervision}
          onClick={onGenerate}
          onFocus={(e) => onControlFocus('generate-macrocycle', e)}
          onBlur={onControlBlur}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 1.35rem',
            borderRadius: '10px',
            border: `1px solid ${requiresClinicalSupervision ? ERROR_BORDER_COLOR : ACCENT_INDIGO}`,
            backgroundColor: requiresClinicalSupervision ? ERROR_SURFACE_BG : ACCENT_INDIGO,
            color: requiresClinicalSupervision ? ERROR_TEXT_SAFE : '#FFFFFF',
            fontSize: '0.88rem',
            fontWeight: 800,
            cursor: requiresClinicalSupervision ? 'not-allowed' : isGenerating ? 'wait' : 'pointer',
            opacity: isGenerating || requiresClinicalSupervision ? 0.68 : 1,
            ...getCommonFocusStyle(focusedControlId === 'generate-macrocycle'),
          }}
        >
          {isGenerating
            ? 'Generazione Macrociclo in corso...'
            : requiresClinicalSupervision
              ? 'Blocco Clinico Art. 348 c.p. — Supervisione Richiesta'
              : `Genera Macrociclo ${model} (${durationWeeks} Settimane)`}
        </button>
      </div>
    </div>
  );
};
