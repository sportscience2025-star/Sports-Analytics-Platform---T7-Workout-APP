/**
 * src/features/onboarding/MultiStaffRbacMatrix.tsx
 * Configuratore matrice granulare permessi RBAC multi-ruolo per Tier 3 Bunker (FLOW-1C):
 * Garantisce la segregazione ermetica GDPR Art. 9: i referti sanitari (EMR) sono accessibili
 * esclusivamente allo staff sanitario autorizzato (`CLUB_DOCTOR`, `CLUB_PHYSIOTHERAPIST`,
 * `NUTRITIONIST`) e bloccati per preparatori, allenatori, match analyst e dirigenti (`ADMIN`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import {
  createDefaultRbacMatrix,
  isClinicalClubRole,
  type ClubOrganigramRole,
  type RbacRolePermissionRow,
} from '../../services/api/enterprise-onboarding-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import { ROLE_DISPLAY_NAMES } from './RosterCensusImportTable';

export const HERMETIC_EMR_SEGREGATION_NOTICE =
  'Segregazione ermetica GDPR Art. 9: l accesso alla Cartella Clinica EMR e bloccato in modo non aggirabile per Head Coach, S&C, Match Analyst, Data Scientist, Admin e Giocatori.';

export interface MultiStaffRbacMatrixProps {
  readonly matrix: readonly RbacRolePermissionRow[];
  readonly isSubmitting?: boolean;
  readonly errorMessage?: string | null;
  readonly onMatrixChange: (nextMatrix: readonly RbacRolePermissionRow[]) => void;
  readonly onBack?: () => void;
  readonly onSubmitProvision?: () => void | Promise<unknown>;
}

/**
 * Tabella interattiva dei permessi RBAC multi-staff con blocco ermetico EMR sui ruoli non sanitari.
 *
 * @param props - Matrice corrente dei permessi, stato invio e callback wizard
 * @returns Matrice RBAC Dark Cockpit con controlli accessibili
 */
export const MultiStaffRbacMatrix: React.FC<MultiStaffRbacMatrixProps> = ({
  matrix,
  isSubmitting = false,
  errorMessage = null,
  onMatrixChange,
  onBack,
  onSubmitProvision,
}) => {
  const togglePermission = (
    role: ClubOrganigramRole,
    key: Exclude<keyof RbacRolePermissionRow, 'role'>
  ): void => {
    if (key === 'canViewEmr' && !isClinicalClubRole(role)) {
      return;
    }
    onMatrixChange(
      matrix.map((row) =>
        row.role === role ? { ...row, [key]: !row[key] } : row
      )
    );
  };

  return (
    <section
      aria-label="Matrice permessi RBAC multi-ruolo e segregazione EMR"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
          padding: '0.8rem 0.9rem',
          borderRadius: '12px',
          backgroundColor: 'rgba(56, 189, 248, 0.08)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
        }}
      >
        <span style={{ fontSize: '0.8125rem', color: ACCENT_CYAN, flex: '1 1 280px' }}>
          {HERMETIC_EMR_SEGREGATION_NOTICE}
        </span>
        <button
          type="button"
          onClick={() => onMatrixChange(createDefaultRbacMatrix())}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.85rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: TEXT_SECONDARY_CONTRAST,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          Ripristina Default RBAC
        </button>
      </div>

      <div
        style={{
          overflowX: 'auto',
          borderRadius: '12px',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          backgroundColor: SURFACE_DARK_BG,
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`, textAlign: 'left' }}>
              <th style={{ padding: '0.6rem' }}>Ruolo Club</th>
              <th style={{ padding: '0.6rem' }}>Semaforo RTP</th>
              <th style={{ padding: '0.6rem' }}>EMR Clinico (Art. 9)</th>
              <th style={{ padding: '0.6rem' }}>Schede Carico</th>
              <th style={{ padding: '0.6rem' }}>Video Tattico</th>
              <th style={{ padding: '0.6rem' }}>Ricerca Silo 3</th>
              <th style={{ padding: '0.6rem' }}>Admin Bunker</th>
            </tr>
          </thead>
          <tbody>
            {matrix.map((row) => {
              const clinicalAllowed = isClinicalClubRole(row.role);
              return (
                <tr key={row.role} style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <td style={{ padding: '0.55rem 0.6rem', fontWeight: 600 }}>
                    <div>{ROLE_DISPLAY_NAMES[row.role]}</div>
                    <div style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>{row.role}</div>
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <input
                      type="checkbox"
                      aria-label={`Semaforo RTP per ${row.role}`}
                      checked={row.canViewRtpAvailability}
                      onChange={() => togglePermission(row.role, 'canViewRtpAvailability')}
                    />
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    {clinicalAllowed ? (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <input
                          type="checkbox"
                          aria-label={`EMR Clinico per ${row.role}`}
                          checked={row.canViewEmr}
                          onChange={() => togglePermission(row.role, 'canViewEmr')}
                        />
                        <span style={{ color: '#34D399', fontWeight: 600 }}>SANITARIO</span>
                      </label>
                    ) : (
                      <span
                        title="Bloccato per ruoli non sanitari (GDPR Art. 9)"
                        style={{
                          display: 'inline-block',
                          padding: '0.2rem 0.45rem',
                          borderRadius: '6px',
                          backgroundColor: ERROR_SURFACE_BG,
                          border: `1px solid ${ERROR_BORDER_COLOR}`,
                          color: ERROR_TEXT_SAFE,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                        }}
                      >
                        BLOCCATO (Art. 9)
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <input
                      type="checkbox"
                      aria-label={`Schede Carico per ${row.role}`}
                      checked={row.canEditPrograms}
                      onChange={() => togglePermission(row.role, 'canEditPrograms')}
                    />
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <input
                      type="checkbox"
                      aria-label={`Video Tattico per ${row.role}`}
                      checked={row.canViewTacticalVideo}
                      onChange={() => togglePermission(row.role, 'canViewTacticalVideo')}
                    />
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <input
                      type="checkbox"
                      aria-label={`Ricerca Silo 3 per ${row.role}`}
                      checked={row.canExportResearchSilo3}
                      onChange={() => togglePermission(row.role, 'canExportResearchSilo3')}
                    />
                  </td>

                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <input
                      type="checkbox"
                      aria-label={`Admin Bunker per ${row.role}`}
                      checked={row.canManageClubAdmin}
                      onChange={() => togglePermission(row.role, 'canManageClubAdmin')}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 0.875rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.85rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      {(onBack || onSubmitProvision) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          {onBack && (
            <button
              type="button"
              disabled={isSubmitting}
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
              Torna a Censimento Organico
            </button>
          )}
          {onSubmitProvision && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                void onSubmitProvision();
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 1.25rem',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: ACCENT_INDIGO,
                color: TEXT_PRIMARY_CONTRAST,
                fontWeight: 700,
                cursor: isSubmitting ? 'wait' : 'pointer',
              }}
            >
              {isSubmitting ? 'Inizializzazione Bunker KMS...' : 'Provisiona Bunker Silo 2 KMS'}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
