/**
 * src/components/wizard/WizardSetupForm.tsx
 * Scopo: Pannello parametri atleta, valutazione del rischio clinico, metodologia consigliata e avvio generazione programma.
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/program, ../../types/clinical, ./wizardConstants.
 */

import React from 'react';
import type { RiskAnalysisProfile } from '../../types/clinical';
import type { PeriodizationMethod } from '../../types/program';
import type { AthleteFormData, PeriodizationDetailInfo } from '../../features/programming/useProgramming';
import { formatRiskLevelLabel, getRiskBadgeColor } from './wizardConstants';

export interface WizardSetupFormProps {
  /** Dati correnti del modulo profilo atleta e parametri allenamento. */
  readonly formData: AthleteFormData;
  /** True se esiste già un programma e il pannello è aperto in modifica. */
  readonly hasActiveProgram: boolean;
  /** Profilo di rischio clinico calcolato sulle condizioni attive. */
  readonly riskProfile: RiskAnalysisProfile;
  /** Metodo di periodizzazione selezionato automaticamente. */
  readonly periodizationMethod: PeriodizationMethod;
  /** Dettagli descrittivi e riferimenti del metodo di periodizzazione. */
  readonly periodizationDetail: PeriodizationDetailInfo;
  /** True durante la generazione asincrona del programma. */
  readonly isGenerating: boolean;
  /** Aggiorna il nome dell'atleta o paziente. */
  readonly onChangeAthleteName: (value: string) => void;
  /** Aggiorna la tipologia del soggetto. */
  readonly onChangePatientType: (value: 'Atleta' | 'Clinico' | 'Clinico_Anziano') => void;
  /** Aggiorna il livello di esperienza. */
  readonly onChangeLevel: (value: 'Principiante' | 'Intermedio' | 'Avanzato') => void;
  /** Aggiorna l'obiettivo primario. */
  readonly onChangeGoal: (
    value: 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione'
  ) => void;
  /** Aggiorna la disciplina sportiva. */
  readonly onChangeSport: (value: string) => void;
  /** Aggiorna la durata del macrociclo in settimane. */
  readonly onChangeDurationWeeks: (weeks: number) => void;
  /** Aggiorna la frequenza settimanale delle sedute. */
  readonly onChangeDaysPerWeek: (days: number) => void;
  /** Avvia la generazione del programma di allenamento. */
  readonly onGenerate: () => void;
  /** Chiude il pannello di configurazione tornando alla scheda attiva. */
  readonly onCancelConfig: () => void;
}

/**
 * Form di configurazione parametri atleta e riepilogo di rischio clinico / metodologia consigliata.
 *
 * @param props - Stato del form, profilo rischio, metodo consigliato e handler di aggiornamento
 * @returns Sezione JSX completa di form e pulsante di generazione
 */
export const WizardSetupForm: React.FC<WizardSetupFormProps> = ({
  formData,
  hasActiveProgram,
  riskProfile,
  periodizationMethod,
  periodizationDetail,
  isGenerating,
  onChangeAthleteName,
  onChangePatientType,
  onChangeLevel,
  onChangeGoal,
  onChangeSport,
  onChangeDurationWeeks,
  onChangeDaysPerWeek,
  onGenerate,
  onCancelConfig,
}) => {
  const riskBadge = getRiskBadgeColor(riskProfile.level);

  return (
    <>
      {hasActiveProgram && (
        <div
          style={{
            background: 'rgba(99, 102, 241, 0.1)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '0.5rem',
            padding: '0.85rem 1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <strong style={{ color: '#818cf8', fontSize: '0.9rem' }}>
              Configurazione Parametri Attiva
            </strong>
            <p style={{ color: '#cbd5e1', fontSize: '0.8rem', margin: '0.2rem 0 0' }}>
              Modifica i parametri dell&apos;atleta, gli obiettivi o le condizioni cliniche e clicca su &ldquo;Genera Programma di Allenamento&rdquo; per ricalcolare tutte le 6 fasi.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelConfig}
            style={{
              background: '#1e293b',
              color: '#94a3b8',
              border: '1px solid #334155',
              minHeight: '44px',
              padding: '0.4rem 0.8rem',
              borderRadius: '0.25rem',
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            Annulla e Torna alla Scheda
          </button>
        </div>
      )}

      <div
        style={{
          background: 'rgba(56, 189, 248, 0.08)',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          borderRadius: '0.5rem',
          padding: '0.75rem 1rem',
          marginBottom: '0.85rem',
          fontSize: '0.8rem',
          color: '#cbd5e1',
        }}
      >
        <strong>Scheda Rapida</strong> — Percorso essenziale con pochi parametri per creare subito il programma. Per anamnesi clinica estesa su 119 patologie e durata fino a 6 mesi, seleziona la scheda <strong>Programmazione Clinica (6 Mesi)</strong>.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '1.5rem' }}>
        <section
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            minWidth: 0,
            boxSizing: 'border-box',
          }}
        >
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
            Profilo Atleta &amp; Parametri Allenamento
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', minWidth: 0 }}>
            <div>
              <label
                htmlFor="wizard-athlete-name"
                style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
              >
                Nome Atleta o Paziente
              </label>
              <input
                id="wizard-athlete-name"
                type="text"
                value={formData.athleteName}
                onChange={(e) => onChangeAthleteName(e.target.value)}
                placeholder="es. Marco Bianchi"
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: '44px',
                  padding: '0.5rem 0.75rem',
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  fontSize: '0.875rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-patient-type"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Tipologia Soggetto
                </label>
                <select
                  id="wizard-patient-type"
                  value={formData.patientType}
                  onChange={(e) =>
                    onChangePatientType(e.target.value as 'Atleta' | 'Clinico' | 'Clinico_Anziano')
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                  }}
                >
                  <option value="Atleta">Atleta / Performance</option>
                  <option value="Clinico">Paziente Clinico</option>
                  <option value="Clinico_Anziano">Clinico Anziano / Fragile</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-level"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Livello Esperienza
                </label>
                <select
                  id="wizard-level"
                  value={formData.level}
                  onChange={(e) =>
                    onChangeLevel(e.target.value as 'Principiante' | 'Intermedio' | 'Avanzato')
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                  }}
                >
                  <option value="Principiante">Principiante</option>
                  <option value="Intermedio">Intermedio</option>
                  <option value="Avanzato">Avanzato</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-goal"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Obiettivo Primario
                </label>
                <select
                  id="wizard-goal"
                  value={formData.goal}
                  onChange={(e) =>
                    onChangeGoal(
                      e.target.value as
                        | 'Forza'
                        | 'Ipertrofia'
                        | 'Potenza'
                        | 'Resistenza'
                        | 'Definizione'
                    )
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                  }}
                >
                  <option value="Forza">Forza Massimale</option>
                  <option value="Ipertrofia">Ipertrofia Funzionale</option>
                  <option value="Potenza">Potenza &amp; RFD</option>
                  <option value="Resistenza">Resistenza Muscolare</option>
                  <option value="Definizione">Definizione / Ricomposizione</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-sport"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Disciplina o Sport
                </label>
                <input
                  id="wizard-sport"
                  type="text"
                  value={formData.sport}
                  onChange={(e) => onChangeSport(e.target.value)}
                  placeholder="es. Powerlifting, Calcio, Basket"
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-duration-weeks"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Durata Macrociclo
                </label>
                <select
                  id="wizard-duration-weeks"
                  value={formData.durationWeeks}
                  onChange={(e) => onChangeDurationWeeks(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                  }}
                >
                  <option value="4">4 Settimane (1 Mese)</option>
                  <option value="6">6 Settimane</option>
                  <option value="8">8 Settimane (2 Mesi)</option>
                  <option value="12">12 Settimane (3 Mesi)</option>
                  <option value="16">16 Settimane (4 Mesi)</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-days-per-week"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Frequenza Settimanale
                </label>
                <select
                  id="wizard-days-per-week"
                  value={formData.daysPerWeek}
                  onChange={(e) => onChangeDaysPerWeek(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                  }}
                >
                  <option value="2">2 Sedute / Settimana</option>
                  <option value="3">3 Sedute / Settimana</option>
                  <option value="4">4 Sedute / Settimana</option>
                  <option value="5">5 Sedute / Settimana</option>
                  <option value="6">6 Sedute / Settimana</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        <section
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
            Valutazione Clinica &amp; Metodologia
          </h3>

          <div
            style={{
              background: riskBadge.bg,
              border: `1px solid ${riskBadge.border}`,
              borderRadius: '0.375rem',
              padding: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: riskBadge.text, textTransform: 'uppercase' }}>
                Livello Rischio Clinico: {formatRiskLevelLabel(riskProfile.level)}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '0.25rem',
                  background: '#0f172a',
                  color: '#e2e8f0',
                }}
              >
                Punteggio: {riskProfile.score}
              </span>
            </div>

            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              Condizioni Attive: {riskProfile.activePathologyCount} | Categorie Critiche:{' '}
              {riskProfile.criticalCategoryPresent ? 'Presenti' : 'Assenti'} | Bonus Comorbilità:{' '}
              {riskProfile.comorbidityBonusApplied ? 'Applicato (+1)' : 'No'}
            </div>

            {riskProfile.notes.length > 0 && (
              <div style={{ marginTop: '0.5rem', borderTop: '1px solid #334155', paddingTop: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8', display: 'block', marginBottom: '0.25rem' }}>
                  Prescrizioni di Sicurezza:
                </span>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.75rem', color: '#cbd5e1' }}>
                  {riskProfile.notes.map((note, idx) => (
                    <li key={idx} style={{ marginBottom: '0.2rem' }}>
                      {note}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div
            style={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                Metodo Consigliato: {periodizationMethod}
              </span>
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.25rem' }}>
              {periodizationDetail.name}
            </div>
            <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.35rem', marginBottom: 0 }}>
              {periodizationDetail.rationale}
            </p>
            <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#a78bfa' }}>
              Riferimenti: {periodizationDetail.keyResearchers}
            </div>
          </div>

          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            style={{
              marginTop: 'auto',
              minHeight: '44px',
              padding: '0.75rem 1.25rem',
              background: '#6366f1',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.375rem',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: isGenerating ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s ease',
            }}
          >
            {isGenerating ? 'Elaborazione Piano In Corso...' : 'Genera Programma di Allenamento'}
          </button>
        </section>
      </div>
    </>
  );
};
