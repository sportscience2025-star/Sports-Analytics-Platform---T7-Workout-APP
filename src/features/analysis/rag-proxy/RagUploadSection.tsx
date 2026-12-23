/**
 * src/features/analysis/rag-proxy/RagUploadSection.tsx
 * Scopo: Sezione 1 dell'enclave RAG per caricamento documenti multi-formato e registrazione note vocali.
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
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../../components/common/ui-state-utils';
import type {
  ConfidentialityLevel,
  UniversalDocumentType,
  UniversalUploadResponse,
} from '../../../services/api/role-based-rag-client';
import { formatNumericValue } from '../../../utils/number-format';
import { CONFIDENTIALITY_OPTIONS, DOCUMENT_TYPE_OPTIONS } from './rag-proxy-constants';

export interface RagUploadSectionProps {
  readonly documentType: UniversalDocumentType;
  readonly onDocumentTypeChange: (value: UniversalDocumentType) => void;
  readonly confidentiality: ConfidentialityLevel;
  readonly onConfidentialityChange: (value: ConfidentialityLevel) => void;
  readonly isUploading: boolean;
  readonly isRecordingAudio: boolean;
  readonly preferredAudioMime: string | null;
  readonly audioStatusNote: string | null;
  readonly uploadError: string | null;
  readonly uploadReceipt: UniversalUploadResponse | null;
  readonly onFileSelected: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  readonly onToggleVoiceNote: () => Promise<void>;
}

/**
 * Pannello di upload documenti protetti e registrazione note vocali staff.
 *
 * @param props Stato upload/audio e callback di gestione
 * @returns Elemento React sezione 1
 */
export function RagUploadSection({
  documentType,
  onDocumentTypeChange,
  confidentiality,
  onConfidentialityChange,
  isUploading,
  isRecordingAudio,
  preferredAudioMime,
  audioStatusNote,
  uploadError,
  uploadReceipt,
  onFileSelected,
  onToggleVoiceNote,
}: RagUploadSectionProps): React.ReactElement {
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
        1. Caricamento documenti e note vocali
      </h4>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: '0.75rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Tipo Documento
          <select
            aria-label="Tipo documento"
            value={documentType}
            onChange={(e) => onDocumentTypeChange(e.target.value as UniversalDocumentType)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {DOCUMENT_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Livello di riservatezza
          <select
            aria-label="Livello di riservatezza"
            value={confidentiality}
            onChange={(e) => onConfidentialityChange(e.target.value as ConfidentialityLevel)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {CONFIDENTIALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.9rem',
            borderRadius: '8px',
            border: `1px dashed ${ACCENT_CYAN}`,
            background: 'rgba(56, 189, 248, 0.08)',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span>{isUploading ? 'Caricamento in corso...' : 'Carica PDF / Excel / Word / CSV / Audio'}</span>
          <input
            type="file"
            aria-label="Seleziona documento o audio da caricare"
            accept=".pdf,.xlsx,.xls,.docx,.doc,.csv,audio/mp4,audio/webm"
            onChange={(e) => void onFileSelected(e)}
            style={{ display: 'none' }}
          />
        </label>

        <button
          type="button"
          onClick={() => void onToggleVoiceNote()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 0.95rem',
            borderRadius: '8px',
            border: '1px solid rgba(251, 191, 36, 0.45)',
            background: isRecordingAudio ? 'rgba(244, 63, 94, 0.18)' : 'rgba(251, 191, 36, 0.12)',
            color: isRecordingAudio ? '#fda4af' : '#fbbf24',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {isRecordingAudio
            ? 'Ferma e invia nota vocale'
            : preferredAudioMime
              ? 'Registra nota vocale'
              : 'Registrazione non supportata'}
        </button>
      </div>

      {audioStatusNote && (
        <div role="status" style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          {audioStatusNote}
        </div>
      )}

      {uploadError && (
        <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
          {uploadError}
        </div>
      )}

      {uploadReceipt && (
        <div
          role="status"
          style={{
            background: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '10px',
            padding: '0.75rem 0.9rem',
            fontSize: '0.82rem',
            color: TEXT_PRIMARY_CONTRAST,
          }}
        >
          <strong>Documento archiviato:</strong>{' '}
          {formatNumericValue(uploadReceipt.chunksCreated, 0)} sezioni indicizzate, regole di sicurezza estratte:{' '}
          {formatNumericValue(uploadReceipt.conflictRulesExtracted.length, 0)}.
        </div>
      )}
    </section>
  );
}
