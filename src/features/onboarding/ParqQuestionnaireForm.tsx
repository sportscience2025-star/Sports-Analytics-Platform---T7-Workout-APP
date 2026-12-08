/**
 * src/features/onboarding/ParqQuestionnaireForm.tsx
 * Form guidato a 7 quesiti del questionario sanitario PAR-Q+ (FLOW-1A).
 * Se una o piu risposte sono positive, attiva l'informativa di cautela protetta MEDICAL_CAUTION
 * tramite il primitivo condiviso ClinicalRedFlagAlert senza bloccare la creazione dell'account.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import type { ParqAnswers } from '../../services/api/onboarding-client';
import { ClinicalRedFlagAlert, type ClinicalRedFlagPayload } from '../../components/common/ClinicalRedFlagAlert';
import {
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { PARQ_QUESTIONS, hasPositiveParqAnswer } from './useConsumerOnboarding';

export const PARQ_CAUTION_ALERT_ID = 'flow-1a-parq-caution';
export const PARQ_FULL_CLEARANCE_TEXT =
  'Nessuna criticita rilevata sui 7 quesiti PAR-Q+: idoneita funzionale piena confermata (FULL_CLEARANCE).';

export interface ParqQuestionnaireFormProps {
  readonly answers: ParqAnswers;
  readonly onAnswerChange: (questionIndex: number, value: boolean) => void;
  readonly onBack: () => void;
  readonly onContinue: () => void;
}

/**
 * Costruisce il payload ClinicalRedFlagAlert per la modalita cautelativa MEDICAL_CAUTION.
 */
function buildParqCautionAlertPayload(): ClinicalRedFlagPayload {
  return {
    id: PARQ_CAUTION_ALERT_ID,
    athleteName: 'Profilo Consumer (Triage PAR-Q+)',
    severity: 'caution',
    rtpColor: 'yellow',
    operationalSummary:
      'Modalita protetta MEDICAL_CAUTION attiva: puoi completare l account e allenarti con Low-Impact Shield (esclusione automatica esercizi AXIAL_HIGH_LOAD). E consigliato un consulto medico preventivo.',
    motorLimitations: [
      'Esclusione automatica categoria AXIAL_HIGH_LOAD (Low-Impact Shield)',
      'Nessun blocco account: proseguimento consentito verso firma manleva',
    ],
    authorizingClinicianLabel: 'Triage Automatico PAR-Q+ (FLOW-1A)',
  };
}

/**
 * Modulo interattivo delle 7 domande PAR-Q+ con attivazione dinamica di ClinicalRedFlagAlert.
 *
 * @param props - Risposte correnti e callback di modifica/navigazione step
 * @returns Lista accessibile dei 7 quesiti SI/NO e feedback clinico immediato
 */
export const ParqQuestionnaireForm: React.FC<ParqQuestionnaireFormProps> = ({
  answers,
  onAnswerChange,
  onBack,
  onContinue,
}) => {
  const [focusedControl, setFocusedControl] = useState<string | null>(null);
  const cautionActive = useMemo(() => hasPositiveParqAnswer(answers), [answers]);
  const cautionPayload = useMemo(() => buildParqCautionAlertPayload(), []);

  return (
    <section
      aria-label="Questionario sanitario PAR-Q+ a 7 domande"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.875rem',
      }}
    >
      <p style={{ margin: 0, color: TEXT_SECONDARY_CONTRAST, fontSize: '0.875rem', lineHeight: 1.5 }}>
        Rispondi con sincerita alle 7 domande di sicurezza cardiovascolare e muscolo-scheletrica.
        Eventuali risposte positive attivano la protezione Low-Impact Shield senza impedirti di
        utilizzare la piattaforma.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
        {PARQ_QUESTIONS.map((question) => {
          const isYes = answers[question.index] === true;
          return (
            <div
              key={question.code}
              style={{
                padding: '0.75rem 0.875rem',
                borderRadius: '12px',
                backgroundColor: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div style={{ flex: '1 1 240px' }}>
                <div style={{ color: TEXT_PRIMARY_CONTRAST, fontSize: '0.875rem', fontWeight: 600 }}>
                  {question.index + 1}. {question.text}
                </div>
                <div style={{ color: TEXT_SECONDARY_CONTRAST, fontSize: '0.75rem', marginTop: '0.2rem' }}>
                  {question.clinicalRationale}
                </div>
              </div>

              <div
                role="group"
                aria-label={`Risposta ${question.code}`}
                style={{ display: 'flex', gap: '0.5rem' }}
              >
                <button
                  type="button"
                  aria-pressed={!isYes}
                  onClick={() => onAnswerChange(question.index, false)}
                  onFocus={(event) => {
                    if (isKeyboardFocusTarget(event.currentTarget)) {
                      setFocusedControl(`${question.code}-no`);
                    }
                  }}
                  onBlur={() => setFocusedControl(null)}
                  style={{
                    minWidth: '58px',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 0.75rem',
                    borderRadius: '8px',
                    border: `1px solid ${!isYes ? 'rgba(16, 185, 129, 0.6)' : SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: !isYes ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                    color: !isYes ? '#34D399' : TEXT_SECONDARY_CONTRAST,
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControl === `${question.code}-no`),
                  }}
                >
                  NO
                </button>
                <button
                  type="button"
                  aria-pressed={isYes}
                  onClick={() => onAnswerChange(question.index, true)}
                  onFocus={(event) => {
                    if (isKeyboardFocusTarget(event.currentTarget)) {
                      setFocusedControl(`${question.code}-si`);
                    }
                  }}
                  onBlur={() => setFocusedControl(null)}
                  style={{
                    minWidth: '58px',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 0.75rem',
                    borderRadius: '8px',
                    border: `1px solid ${isYes ? 'rgba(240, 180, 41, 0.65)' : SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: isYes ? 'rgba(240, 180, 41, 0.18)' : 'transparent',
                    color: isYes ? '#F0B429' : TEXT_SECONDARY_CONTRAST,
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControl === `${question.code}-si`),
                  }}
                >
                  SI
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {cautionActive ? (
        <ClinicalRedFlagAlert
          payload={cautionPayload}
          variant="banner"
          roleOverride="athlete"
          hasClinicalLicenseOverride={false}
        />
      ) : (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#34D399',
            fontSize: '0.875rem',
            fontWeight: 600,
          }}
        >
          {PARQ_FULL_CLEARANCE_TEXT}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginTop: '0.25rem',
        }}
      >
        <button
          type="button"
          onClick={onBack}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: 'transparent',
            color: TEXT_SECONDARY_CONTRAST,
            cursor: 'pointer',
          }}
        >
          Indietro
        </button>
        <button
          type="button"
          onClick={onContinue}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1.25rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: ACCENT_INDIGO,
            color: TEXT_PRIMARY_CONTRAST,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Continua a Manleva & Consensi
        </button>
      </div>
    </section>
  );
};
