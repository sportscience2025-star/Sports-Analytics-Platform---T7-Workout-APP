/**
 * src/features/onboarding/BunkerSecurityAuditView.tsx
 * Pannello stato crittografia Cloud KMS (CMEK AES-256-GCM), federazione SAML/FIDO2/mTLS,
 * etichettatura esplicita `SIMULATED_LOCAL_PREVIEW` in dev (ADR-04) e log audit WORM immutabili.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import {
  ENTERPRISE_PREVIEW_TAG,
  type EnterpriseExecutionMode,
  type WormAuditLogEntry,
} from '../../services/api/enterprise-onboarding-client';
import { SILO2_CLUB_BUNKER } from '../../types/tier';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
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
} from '../../components/common/ui-state-utils';

export interface BunkerSecurityAuditViewProps {
  readonly clubTenantId: string;
  readonly kmsKeyResourceName: string;
  readonly registeredMembersCount: number;
  readonly researchOptInCount: number;
  readonly executionMode: EnterpriseExecutionMode;
  readonly wormAuditLogs: readonly WormAuditLogEntry[];
  readonly onReset?: () => void;
  readonly onFinish?: () => void;
}

/**
 * Vista riepilogo crittografia KMS, isolamento Silo 2 e registro WORM immutabile.
 *
 * @param props - Metadati enclave KMS, contatori organico e voci WORM Audit
 * @returns Pannello sicurezza Enterprise Bunker Dark Cockpit
 */
export const BunkerSecurityAuditView: React.FC<BunkerSecurityAuditViewProps> = ({
  clubTenantId,
  kmsKeyResourceName,
  registeredMembersCount,
  researchOptInCount,
  executionMode,
  wormAuditLogs,
  onReset,
  onFinish,
}) => {
  const isLocalPreview = executionMode === ENTERPRISE_PREVIEW_TAG;

  return (
    <section
      aria-label="Stato sicurezza crittografica area riservata club e registro verifiche"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      {isLocalPreview && (
        <div
          role="status"
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            backgroundColor: WARNING_SURFACE_BG,
            border: `1px solid ${WARNING_BORDER_COLOR}`,
            color: WARNING_TEXT_SAFE,
            fontSize: '0.8125rem',
            fontWeight: 600,
          }}
        >
          Anteprima locale di sviluppo: l&apos;accesso federato, la chiave di sicurezza hardware,
          la cifratura avanzata e i certificati dedicati operano esclusivamente lato server in produzione.
        </div>
      )}

      <div
        style={{
          padding: '0.95rem 1rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_SUBTLE_BG,
          border: '1px solid rgba(16, 185, 129, 0.38)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Archivio Dati</div>
          <div style={{ fontWeight: 700, color: '#34D399' }}>Area Riservata Club</div>
        </div>
        <div>
          <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Codice Societario</div>
          <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>{clubTenantId}</div>
        </div>
        <div>
          <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Organico / Consenso Ricerca</div>
          <div style={{ fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            {registeredMembersCount} membri ({researchOptInCount} con consenso)
          </div>
        </div>
        <div>
          <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Modalità Esecuzione</div>
          <div style={{ fontWeight: 700, color: ACCENT_CYAN }}>
            {isLocalPreview ? 'Anteprima locale' : 'Produzione protetta'}
          </div>
        </div>
      </div>

      <div
        style={{
          padding: '0.75rem 0.9rem',
          borderRadius: '10px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          fontSize: '0.78rem',
          color: TEXT_SECONDARY_CONTRAST,
          wordBreak: 'break-all',
        }}
      >
        Sicurezza crittografica chiave dedicata:{' '}
        <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{kmsKeyResourceName}</strong>
      </div>

      <div
        style={{
          overflowX: 'auto',
          borderRadius: '12px',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          backgroundColor: SURFACE_CARD_BG,
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`, textAlign: 'left' }}>
              <th style={{ padding: '0.55rem' }}>Timestamp UTC</th>
              <th style={{ padding: '0.55rem' }}>Attore / Servizio</th>
              <th style={{ padding: '0.55rem' }}>Evento di controllo immutabile</th>
              <th style={{ padding: '0.55rem' }}>Sigillo SHA-256</th>
            </tr>
          </thead>
          <tbody>
            {wormAuditLogs.map((entry) => (
              <tr key={entry.id} style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                <td style={{ padding: '0.5rem 0.55rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {entry.timestampUtc}
                </td>
                <td style={{ padding: '0.5rem 0.55rem', fontWeight: 600 }}>{entry.actorLabel}</td>
                <td style={{ padding: '0.5rem 0.55rem' }}>{entry.action}</td>
                <td
                  style={{
                    padding: '0.5rem 0.55rem',
                    fontFamily: 'monospace',
                    color: ACCENT_CYAN,
                  }}
                >
                  {entry.sha256Seal.slice(0, 16)}...
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(onReset || onFinish) && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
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
              Nuova Configurazione Club
            </button>
          )}
          {onFinish && (
            <button
              type="button"
              onClick={onFinish}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 1.25rem',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: ACCENT_INDIGO,
                color: TEXT_PRIMARY_CONTRAST,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Accedi all'Area Riservata Club
            </button>
          )}
        </div>
      )}
    </section>
  );
};
