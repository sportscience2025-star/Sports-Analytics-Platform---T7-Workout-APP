/**
 * src/components/exercises/AddExerciseModal.tsx
 * Modale per l'inserimento di un esercizio personalizzato (Custom Exercise).
 * Convalida i dati secondo l'interfaccia Exercise e persiste nei custom exercises.
 * Rispetta la Regola 01 (Zero emoji spontanee) e Regola R1 (Zero any).
 */

import React, { useState } from 'react';
import type {
  Exercise,
  ExerciseLevel,
  ExerciseQuality,
  ExerciseType,
} from '../../types/exercise';
import { useModalDialog } from '../../hooks/useModalDialog';
import { getAllExercises } from '../../data/exercises/index';

export interface AddExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (exercise: Exercise) => void;
}

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;
const MIN_TOUCH_TARGET_PX = 44;

const MUSCLE_OPTIONS = [
  'Pettorale Maggiore (Capo Sternocostale)',
  'Pettorale Maggiore (Capo Clavicolare)',
  'Gran Dorsale',
  'Trapezio (Medio/Inferiore)',
  'Erettori Spinali',
  'Deltoide Anteriore',
  'Deltoide Laterale',
  'Deltoide Posteriore',
  'Bicipite Brachiale (Capo Lungo)',
  'Bicipite Brachiale (Capo Breve)',
  'Tricipite Brachiale (Capo Laterale)',
  'Tricipite Brachiale (Capo Lungo)',
  'Brachioradiale',
  'Vasto Laterale',
  'Retto Femorale',
  'Bicipite Femorale',
  'Grande Gluteo',
  'Medio Gluteo',
  'Gastrocnemio',
  'Soleo',
  "Retto dell'Addome",
  "Traverso dell'Addome",
  'Obliquo Esterno',
];

const EQUIPMENT_OPTIONS = [
  'Bilanciere',
  'Manubri',
  'Macchine',
  'Cavi',
  'Corpo Libero',
  'Sbarra Trazioni',
  'Kettlebell',
  'Elastici',
  'Panca',
];

/**
 * Modale per la creazione di un esercizio personalizzato nel catalogo.
 * Implementa WAI-ARIA Dialog con focus trap, Escape e layout mobile-first senza overflow.
 * @param props Stato apertura e callback di chiusura o salvataggio esercizio
 * @returns Dialog accessibile o null quando chiuso
 */
export const AddExerciseModal: React.FC<AddExerciseModalProps> = ({
  isOpen,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState<string>('');
  const [nameEn, setNameEn] = useState<string>('');
  const [primaryMuscle, setPrimaryMuscle] = useState<string>(MUSCLE_OPTIONS[0]);
  const [secondaryMusclesStr, setSecondaryMusclesStr] = useState<string>('');
  const [type, setType] = useState<ExerciseType>('Multiarticolare');
  const [level, setLevel] = useState<ExerciseLevel>('Intermedio');
  const [equipment, setEquipment] = useState<string>(EQUIPMENT_OPTIONS[0]);
  const [quality, setQuality] = useState<ExerciseQuality>('Ipertrofia');
  const [description, setDescription] = useState<string>('');
  const [setupStr, setSetupStr] = useState<string>('');
  const [stepsStr, setStepsStr] = useState<string>('');
  const [cuesStr, setCuesStr] = useState<string>('');
  const [commonError, setCommonError] = useState<string>('');
  const [errorFix, setErrorFix] = useState<string>('');
  const [baseExerciseId, setBaseExerciseId] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const certifiedBaseExercises = getAllExercises();

  const { dialogRef, titleId } = useModalDialog({
    isOpen,
    onClose,
  });

  if (!isOpen) return null;

  /**
   * Valida i campi del form e salva il nuovo esercizio personalizzato.
   * @param e Evento submit del form
   */
  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!name.trim()) {
      setValidationError('Il nome dell esercizio è obbligatorio.');
      return;
    }

    const secondaryMuscles = secondaryMusclesStr
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const setup = setupStr
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const steps = stepsStr
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const cues = cuesStr
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const errors = commonError.trim()
      ? [
          {
            error: commonError.trim(),
            why: 'Movimento scorretto o compensazione cinematica.',
            fix: errorFix.trim() || 'Correggi l assetto tecnico riducendo il carico.',
          },
        ]
      : [];

    const newExercise: Exercise = {
      id: `custom_${Date.now()}`,
      name: name.trim(),
      nameEn: nameEn.trim() || undefined,
      primaryMuscle,
      secondaryMuscles: secondaryMuscles.length > 0 ? secondaryMuscles : undefined,
      muscles: [primaryMuscle, ...secondaryMuscles],
      type,
      level,
      equipment,
      quality,
      description: description.trim() || `Esercizio personalizzato per ${primaryMuscle}.`,
      execution: {
        setup: setup.length > 0 ? setup : undefined,
        steps: steps.length > 0 ? steps : ['Esecuzione controllata del movimento.'],
        cues: cues.length > 0 ? cues : undefined,
      },
      errors,
      baseExerciseId: baseExerciseId || undefined,
    };

    onSave(newExercise);
    // Reset form
    setName('');
    setNameEn('');
    setSecondaryMusclesStr('');
    setDescription('');
    setSetupStr('');
    setStepsStr('');
    setCuesStr('');
    setCommonError('');
    setErrorFix('');
    setBaseExerciseId('');
    setValidationError(null);
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
        boxSizing: 'border-box',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{
          background: '#0b1329',
          border: '1px solid #1e293b',
          borderRadius: '0.75rem',
          maxWidth: '650px',
          width: '100%',
          minWidth: 0,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            padding: '1.15rem 1.25rem',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            background: '#080c16',
          }}
        >
          <h2
            id={titleId}
            style={{
              fontSize: '1.2rem',
              fontWeight: 700,
              color: '#f8fafc',
              margin: 0,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            Aggiungi Nuovo Esercizio Personalizzato
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Chiudi finestra nuovo esercizio"
            onClick={onClose}
            style={{
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              width: `${MIN_TOUCH_TARGET_PX}px`,
              height: `${MIN_TOUCH_TARGET_PX}px`,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {validationError && (
            <div style={{ background: '#7f1d1d', color: '#fecaca', padding: '0.75rem', borderRadius: '0.375rem', fontSize: '0.85rem' }}>
              {validationError}
            </div>
          )}

          <div>
            <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
              Nome Esercizio *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Spinte con Manubri su Panca Inclinata"
              style={{
                width: '100%',
                minWidth: 0,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                color: '#f8fafc',
                padding: '0.5rem 0.75rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div className="modal-form-grid-2">
            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Gruppo Muscolare Primario *
              </label>
              <select
                value={primaryMuscle}
                onChange={(e) => setPrimaryMuscle(e.target.value)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  padding: '0.5rem 0.75rem',
                  boxSizing: 'border-box',
                }}
              >
                {MUSCLE_OPTIONS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Attrezzatura *
              </label>
              <select
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  padding: '0.5rem 0.75rem',
                  boxSizing: 'border-box',
                }}
              >
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <option key={eq} value={eq}>{eq}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="modal-form-grid-3">
            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Tipologia *
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ExerciseType)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  padding: '0.5rem 0.75rem',
                  boxSizing: 'border-box',
                }}
              >
                <option value="Multiarticolare">Multiarticolare</option>
                <option value="Isolamento">Isolamento</option>
                <option value="Isometrico">Isometrico</option>
              </select>
            </div>

            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Livello *
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as ExerciseLevel)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  padding: '0.5rem 0.75rem',
                  boxSizing: 'border-box',
                }}
              >
                <option value="Principiante">Principiante</option>
                <option value="Intermedio">Intermedio</option>
                <option value="Avanzato">Avanzato</option>
              </select>
            </div>

            <div style={{ minWidth: 0 }}>
              <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Qualità Atletica *
              </label>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as ExerciseQuality)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  padding: '0.5rem 0.75rem',
                  boxSizing: 'border-box',
                }}
              >
                <option value="Forza">Forza</option>
                <option value="Ipertrofia">Ipertrofia</option>
                <option value="Potenza">Potenza</option>
                <option value="Stabilità">Stabilità</option>
                <option value="Resistenza">Resistenza</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
              Modello 3D Certificato Collegato (opzionale)
            </label>
            <select
              value={baseExerciseId}
              onChange={(e) => setBaseExerciseId(e.target.value)}
              style={{
                width: '100%',
                minWidth: 0,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                color: '#f8fafc',
                padding: '0.5rem 0.75rem',
                boxSizing: 'border-box',
              }}
            >
              <option value="">-- Nessun modello 3D base collegato --</option>
              {certifiedBaseExercises.slice(0, 60).map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
              Descrizione Biomeccanica
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Focalizzazione biomeccanica e piano del movimento..."
              style={{
                width: '100%',
                minWidth: 0,
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                color: '#f8fafc',
                padding: '0.5rem 0.75rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: '#334155',
                color: '#f8fafc',
                border: 'none',
                borderRadius: '0.375rem',
                padding: '0.5rem 1rem',
                minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                cursor: 'pointer',
              }}
            >
              Annulla
            </button>
            <button
              type="submit"
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.375rem',
                padding: '0.5rem 1.25rem',
                minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Salva Esercizio
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
