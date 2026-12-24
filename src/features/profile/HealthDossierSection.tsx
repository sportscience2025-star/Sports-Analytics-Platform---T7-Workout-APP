/**
 * src/features/profile/HealthDossierSection.tsx
 * Sezione personale del Dossier Salute e anamnesi (TASK-039, GDPR Art. 9).
 * Consente la consultazione di certificato medico, referti e piani personali e l'upload
 * controllato (solo PDF, JPEG, PNG fino a 10 MB), garantendo zero ritorno dati verso Movely HR.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useCallback } from 'react';
import {
  HEALTH_DOC_CATEGORY_LABELS,
  HEALTH_DOC_STATUS_LABELS,
  formatFileSize,
  validateHealthDocumentUpload,
  type HealthDocumentCategory,
  type HealthDocumentStatus,
  type PersonalHealthDocument,
} from '../../services/api/profile-bridge-client';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';
const COLOR_WARNING = '#F79009';
const COLOR_DANGER = '#F04438';

const STATUS_COLORS: Readonly<Record<HealthDocumentStatus, string>> = Object.freeze({
  valid: COLOR_SUCCESS,
  expiring_soon: COLOR_WARNING,
  expired: COLOR_DANGER,
});

const CATEGORY_OPTIONS: readonly HealthDocumentCategory[] = Object.freeze([
  'medical_certificate',
  'lab_report',
  'clinical_plan',
]);

export interface HealthDossierSectionProps {
  /** Elenco dei documenti sanitari personali dell'utente autenticato. */
  readonly documents: readonly PersonalHealthDocument[];
  /** Indica se la sessione consente la consultazione del dossier personale. */
  readonly canAccessDossier: boolean;
  /** Stato caricamento/salvataggio upload in corso. */
  readonly isUploading?: boolean;
  /** Callback chiamata per salvare un nuovo documento validato. */
  readonly onUploadDocument: (payload: {
    readonly title: string;
    readonly category: HealthDocumentCategory;
    readonly fileName: string;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly expiresAt?: string;
  }) => void;
}

/**
 * Renderizza la sezione Dossier Salute personale con form di caricamento validato e avviso privacy.
 */
export const HealthDossierSection: React.FC<HealthDossierSectionProps> = ({
  documents,
  canAccessDossier,
  isUploading = false,
  onUploadDocument,
}) => {
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<HealthDocumentCategory>('medical_certificate');
  const [expiresAt, setExpiresAt] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>): void => {
    setValidationError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validation = validateHealthDocumentUpload({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!validation.valid) {
      setSelectedFile(null);
      setValidationError(validation.message ?? 'File non valido.');
      return;
    }
    setSelectedFile(file);
  }, []);

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      if (!selectedFile) {
        setValidationError('Seleziona un documento PDF, JPEG o PNG prima di salvare.');
        return;
      }
      const validation = validateHealthDocumentUpload({
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        sizeBytes: selectedFile.size,
      });
      if (!validation.valid) {
        setValidationError(validation.message ?? 'File non valido.');
        return;
      }
      setValidationError(null);
      onUploadDocument({
        title: title.trim() || selectedFile.name,
        category,
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        sizeBytes: selectedFile.size,
        expiresAt: expiresAt.trim() || undefined,
      });
      setTitle('');
      setExpiresAt('');
      setSelectedFile(null);
    },
    [category, expiresAt, onUploadDocument, selectedFile, title]
  );

  return (
    <section
      aria-labelledby="profile-health-dossier-heading"
      style={{
        backgroundColor: CARD_BG,
        border: `1px solid ${CARD_BORDER}`,
        borderRadius: '16px',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.125rem',
      }}
    >
      <div>
        <h2
          id="profile-health-dossier-heading"
          style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}
        >
          Dossier salute e documenti personali
        </h2>
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY, maxWidth: '72ch' }}>
          Area personale protetta per certificati medici, referti e piani individuali.
          Nessun dato sanitario presente in questa sezione viene condiviso con il datore di lavoro Movely.
        </p>
      </div>

      {!canAccessDossier ? (
        <div
          role="alert"
          style={{
            padding: '1rem',
            borderRadius: '12px',
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${COLOR_WARNING}`,
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          Effettua l’accesso con il tuo account personale per consultare e caricare documenti sanitari.
        </div>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                minWidth: '620px',
                fontSize: '0.875rem',
              }}
            >
              <thead>
                <tr style={{ borderBottom: `1px solid ${CARD_BORDER}`, textAlign: 'left' }}>
                  <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Documento</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Categoria</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Dimensione</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500 }}>Scadenza</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY, fontWeight: 500, textAlign: 'right' }}>
                    Stato
                  </th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const statusColor = STATUS_COLORS[doc.status];
                  return (
                    <tr key={doc.docId} style={{ borderBottom: `1px solid ${CARD_BORDER}` }}>
                      <td style={{ padding: '0.75rem 0.5rem', color: TEXT_PRIMARY, fontWeight: 500 }}>
                        <div>{doc.title}</div>
                        <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY, fontWeight: 400 }}>
                          {doc.fileName}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                        {HEALTH_DOC_CATEGORY_LABELS[doc.category]}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                        {formatFileSize(doc.sizeBytes)}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: TEXT_SECONDARY }}>
                        {doc.expiresAt ?? '—'}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '0.25rem 0.625rem',
                            borderRadius: '999px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            color: statusColor,
                            border: `1px solid ${statusColor}`,
                          }}
                        >
                          {HEALTH_DOC_STATUS_LABELS[doc.status]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleSubmit}
            style={{
              backgroundColor: SUBTLE_SURFACE,
              border: `1px solid ${CARD_BORDER}`,
              borderRadius: '12px',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.875rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600, color: TEXT_PRIMARY }}>
              Carica un nuovo documento
            </h3>
            <p style={{ margin: 0, fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
              Formati ammessi: PDF, JPEG o PNG. Dimensione massima: 10 MB.
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '0.75rem',
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                <span>Titolo documento</span>
                <input
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Es. Certificato medico 2027"
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    border: `1px solid ${CARD_BORDER}`,
                    backgroundColor: CARD_BG,
                    color: TEXT_PRIMARY,
                    fontSize: '0.875rem',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                <span>Categoria</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value as HealthDocumentCategory)}
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    border: `1px solid ${CARD_BORDER}`,
                    backgroundColor: CARD_BG,
                    color: TEXT_PRIMARY,
                    fontSize: '0.875rem',
                  }}
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {HEALTH_DOC_CATEGORY_LABELS[opt]}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                <span>Data scadenza (facoltativa)</span>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    border: `1px solid ${CARD_BORDER}`,
                    backgroundColor: CARD_BG,
                    color: TEXT_PRIMARY,
                    fontSize: '0.875rem',
                  }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={handleFileChange}
                aria-label="Seleziona documento sanitario da caricare"
                style={{
                  color: TEXT_SECONDARY,
                  fontSize: '0.8125rem',
                  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                }}
              />
              <button
                type="submit"
                disabled={isUploading}
                style={{
                  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                  padding: '0.5rem 1.125rem',
                  borderRadius: '10px',
                  border: `1px solid ${COLOR_ACCENT}`,
                  backgroundColor: 'rgba(94, 106, 210, 0.22)',
                  color: TEXT_PRIMARY,
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: isUploading ? 'wait' : 'pointer',
                }}
              >
                {isUploading ? 'Caricamento...' : 'Salva nel dossier'}
              </button>
            </div>

            {validationError && (
              <div
                role="alert"
                style={{
                  padding: '0.625rem 0.875rem',
                  borderRadius: '8px',
                  border: `1px solid ${COLOR_DANGER}`,
                  backgroundColor: 'rgba(240, 68, 56, 0.14)',
                  color: TEXT_PRIMARY,
                  fontSize: '0.8125rem',
                }}
              >
                {validationError}
              </div>
            )}
          </form>
        </>
      )}
    </section>
  );
};
