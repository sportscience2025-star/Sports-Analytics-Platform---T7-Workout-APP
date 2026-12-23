/**
 * src/features/onboarding/RosterCensusImportTable.tsx
 * Tabella interattiva per il Censimento Organico RBAC Enterprise (FLOW-1C #13):
 * - Import massivo CSV/TSV (via `parseRosterCensusCsv` -> `src/parser/file-readers.ts`) ed `.xlsx` (`exceljs`)
 * - Gestione completa dei 9 ruoli club (`HEAD_COACH`, `STRENGTH_CONDITIONING_HEAD`, `CLUB_DOCTOR`,
 *   `CLUB_PHYSIOTHERAPIST`, `TACTICAL_MATCH_ANALYST`, `DATA_SCIENTIST`, `NUTRITIONIST`, `ADMIN`, `PLAYER`)
 * - Flag granulare `optInResearchWarehouse` (Silo 3 Research pseudonimizzato)
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState } from 'react';
import {
  CLUB_ORGANIGRAM_ROLES,
  isClinicalClubRole,
  normalizeClubRoleInput,
  parseRosterCensusCsv,
  type ClubOrganigramRole,
  type RosterCensusMember,
} from '../../services/api/enterprise-onboarding-client';
import { generateUuidV4 } from '../../services/api/engine-adapter';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

export const CENSUS_FILE_INPUT_ID = 't7-enterprise-census-file';

export const DEMO_ORGANIGRAM_CSV = [
  'fullName,corporateEmail,role,squadGroup,optInResearchWarehouse',
  'Marco Verdi,m.verdi@club-demo.it,HEAD_COACH,Prima Squadra,false',
  'Luca Bianchi,l.bianchi@club-demo.it,STRENGTH_CONDITIONING_HEAD,Prima Squadra,true',
  'Dott.ssa Elena Neri,e.neri@club-demo.it,CLUB_DOCTOR,Staff Sanitario,true',
  'Paolo Gialli,p.gialli@club-demo.it,CLUB_PHYSIOTHERAPIST,Staff Sanitario,false',
  'Matteo Blu,m.blu@club-demo.it,TACTICAL_MATCH_ANALYST,Match Studio,false',
  'Giulia Viola,g.viola@club-demo.it,DATA_SCIENTIST,Performance Lab,true',
  'Dott. Davide Bruni,d.bruni@club-demo.it,NUTRITIONIST,Staff Sanitario,false',
  'Andrea Conti,a.conti@club-demo.it,ADMIN,Direzione Club,false',
  'Federico Rossi,f.rossi@club-demo.it,PLAYER,Prima Squadra,true',
].join('\n');

export const ROLE_DISPLAY_NAMES: Readonly<Record<ClubOrganigramRole, string>> = Object.freeze({
  HEAD_COACH: 'Head Coach',
  STRENGTH_CONDITIONING_HEAD: 'Head S&C',
  CLUB_DOCTOR: 'Medico Sociale',
  CLUB_PHYSIOTHERAPIST: 'Fisioterapista',
  TACTICAL_MATCH_ANALYST: 'Match Analyst',
  DATA_SCIENTIST: 'Data Scientist',
  NUTRITIONIST: 'Nutrizionista',
  ADMIN: 'Admin Club',
  PLAYER: 'Giocatore / Atleta',
});

export interface RosterCensusImportTableProps {
  readonly members: readonly RosterCensusMember[];
  readonly onMembersChange: (members: readonly RosterCensusMember[]) => void;
  readonly onBack?: () => void;
  readonly onContinue?: () => void;
}

/**
 * Carica un workbook `.xlsx` tramite import dinamico di `exceljs` convertendolo in `RosterCensusMember[]`.
 */
async function parseXlsxCensusBuffer(buffer: ArrayBuffer): Promise<RosterCensusMember[]> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return [];
  }

  const imported: RosterCensusMember[] = [];
  sheet.eachRow((row, rowNumber) => {
    const fullName = row.getCell(1).text.trim();
    const corporateEmail = row.getCell(2).text.trim();
    if (!fullName || !corporateEmail) {
      return;
    }
    if (
      rowNumber === 1 &&
      (fullName.toLowerCase().includes('name') ||
        fullName.toLowerCase().includes('nome') ||
        corporateEmail.toLowerCase().includes('email'))
    ) {
      return;
    }

    const role = normalizeClubRoleInput(row.getCell(3).text);
    const squadGroup = row.getCell(4).text.trim() || 'Prima Squadra';
    const rawOptIn = row.getCell(5).text.trim().toLowerCase();
    const optInResearchWarehouse =
      rawOptIn === 'true' || rawOptIn === '1' || rawOptIn === 'si' || rawOptIn === 'yes';

    imported.push({
      id: `xlsx_${rowNumber}_${generateUuidV4().slice(0, 6)}`,
      fullName,
      corporateEmail,
      role,
      squadGroup,
      optInResearchWarehouse,
    });
  });

  return imported;
}

/**
 * Tabella censimento organico RBAC con import massivo CSV/XLSX e consenso Silo 3 `optInResearchWarehouse`.
 *
 * @param props - Elenco membri corrente, callback mutazione e navigazione wizard
 * @returns Vista organigramma interattiva Dark Cockpit
 */
export const RosterCensusImportTable: React.FC<RosterCensusImportTableProps> = ({
  members,
  onMembersChange,
  onBack,
  onContinue,
}) => {
  const [newName, setNewName] = useState<string>('');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newRole, setNewRole] = useState<ClubOrganigramRole>('PLAYER');
  const [newSquad, setNewSquad] = useState<string>('Prima Squadra');
  const [newOptIn, setNewOptIn] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);

  const summary = useMemo(() => {
    let clinicalCount = 0;
    let playerCount = 0;
    let researchOptInCount = 0;
    for (const member of members) {
      if (isClinicalClubRole(member.role)) {
        clinicalCount += 1;
      }
      if (member.role === 'PLAYER') {
        playerCount += 1;
      }
      if (member.optInResearchWarehouse) {
        researchOptInCount += 1;
      }
    }
    return {
      total: members.length,
      clinicalCount,
      playerCount,
      researchOptInCount,
    };
  }, [members]);

  const handleFileImport = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setImportError(null);
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.xlsx')) {
        const buffer = await file.arrayBuffer();
        const parsedXlsx = await parseXlsxCensusBuffer(buffer);
        if (parsedXlsx.length === 0) {
          setImportError('Nessuna riga valida trovata nel file XLSX selezionato.');
          return;
        }
        onMembersChange([...members, ...parsedXlsx]);
      } else {
        const text = await file.text();
        const parsedCsv = parseRosterCensusCsv(text);
        if (parsedCsv.length === 0) {
          setImportError('Nessuna riga valida trovata nel file CSV/TSV selezionato.');
          return;
        }
        onMembersChange([...members, ...parsedCsv]);
      }
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Errore durante la lettura del file censimento.'
      );
    } finally {
      event.target.value = '';
    }
  };

  const handleAddManualMember = (): void => {
    if (!newName.trim() || !newEmail.trim().includes('@')) {
      setImportError('Inserire nome completo ed email aziendale valida per aggiungere un membro.');
      return;
    }
    setImportError(null);
    onMembersChange([
      ...members,
      {
        id: `manual_${generateUuidV4().slice(0, 8)}`,
        fullName: newName.trim(),
        corporateEmail: newEmail.trim(),
        role: newRole,
        squadGroup: newSquad.trim() || 'Prima Squadra',
        optInResearchWarehouse: newOptIn,
      },
    ]);
    setNewName('');
    setNewEmail('');
    setNewOptIn(false);
  };

  return (
    <section
      aria-label="Censimento organigramma club e consenso ricerca scientifica"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      {/* Riepilogo e Import CSV/XLSX */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
          padding: '0.8rem 0.9rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_SUBTLE_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        }}
      >
        <div style={{ fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
          Organico censito: <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{summary.total}</strong> |{' '}
          Sanitari EMR: <strong style={{ color: ACCENT_CYAN }}>{summary.clinicalCount}</strong> |{' '}
          Giocatori: <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{summary.playerCount}</strong> |{' '}
          Consenso Ricerca Scientifica:{' '}
          <strong style={{ color: '#34D399' }}>{summary.researchOptInCount}</strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <label
            htmlFor={CENSUS_FILE_INPUT_ID}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.875rem',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              cursor: 'pointer',
            }}
          >
            Importa CSV / XLSX
            <input
              id={CENSUS_FILE_INPUT_ID}
              type="file"
              accept=".csv,.txt,.xlsx"
              onChange={(event) => {
                void handleFileImport(event);
              }}
              style={{ display: 'none' }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              setImportError(null);
              onMembersChange(parseRosterCensusCsv(DEMO_ORGANIGRAM_CSV));
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.875rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_CARD_BG,
              color: TEXT_SECONDARY_CONTRAST,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            Carica Organigramma Demo (9 Ruoli)
          </button>
        </div>
      </div>

      {/* Inserimento manuale rapido */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.5rem',
          alignItems: 'end',
        }}
      >
        <input
          type="text"
          value={newName}
          placeholder="Nome e Cognome"
          aria-label="Nome nuovo membro organigramma"
          onChange={(event) => setNewName(event.target.value)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.65rem',
            borderRadius: '8px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        />
        <input
          type="email"
          value={newEmail}
          placeholder="email@club.it"
          aria-label="Email aziendale nuovo membro"
          onChange={(event) => setNewEmail(event.target.value)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.65rem',
            borderRadius: '8px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        />
        <select
          value={newRole}
          aria-label="Ruolo staff nuovo membro"
          onChange={(event) => setNewRole(event.target.value as ClubOrganigramRole)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.65rem',
            borderRadius: '8px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        >
          {CLUB_ORGANIGRAM_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_DISPLAY_NAMES[role]}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={newSquad}
          placeholder="Gruppo / Squadra"
          aria-label="Gruppo squadra nuovo membro"
          onChange={(event) => setNewSquad(event.target.value)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.65rem',
            borderRadius: '8px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            color: TEXT_PRIMARY_CONTRAST,
          }}
        />
        <label
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: '0.78rem',
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          <input
            type="checkbox"
            checked={newOptIn}
            onChange={(event) => setNewOptIn(event.target.checked)}
          />
          <span>Consenso Ricerca</span>
        </label>
        <button
          type="button"
          onClick={handleAddManualMember}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '8px',
            border: 'none',
            backgroundColor: ACCENT_INDIGO,
            color: TEXT_PRIMARY_CONTRAST,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Aggiungi
        </button>
      </div>

      {importError && (
        <div
          role="alert"
          style={{
            padding: '0.65rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.825rem',
          }}
        >
          {importError}
        </div>
      )}

      {/* Tabella Organigramma */}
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
              <th style={{ padding: '0.6rem' }}>Nominativo</th>
              <th style={{ padding: '0.6rem' }}>Email Aziendale</th>
              <th style={{ padding: '0.6rem' }}>Ruolo Organigramma</th>
              <th style={{ padding: '0.6rem' }}>Gruppo</th>
              <th style={{ padding: '0.6rem' }}>Consenso Ricerca</th>
              <th style={{ padding: '0.6rem' }}>Azione</th>
            </tr>
          </thead>
          <tbody>
            {members.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '1rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Nessun membro censito. Importa un file CSV/XLSX oppure carica l'organigramma demo.
                </td>
              </tr>
            ) : (
              members.map((member) => (
                <tr key={member.id} style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <td style={{ padding: '0.55rem 0.6rem', fontWeight: 600 }}>{member.fullName}</td>
                  <td style={{ padding: '0.55rem 0.6rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {member.corporateEmail}
                  </td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <select
                      value={member.role}
                      aria-label={`Ruolo per ${member.fullName}`}
                      onChange={(event) => {
                        const updatedRole = event.target.value as ClubOrganigramRole;
                        onMembersChange(
                          members.map((m) => (m.id === member.id ? { ...m, role: updatedRole } : m))
                        );
                      }}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.25rem 0.45rem',
                        borderRadius: '6px',
                        backgroundColor: SURFACE_SUBTLE_BG,
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        color: TEXT_PRIMARY_CONTRAST,
                      }}
                    >
                      {CLUB_ORGANIGRAM_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_DISPLAY_NAMES[role] ?? role}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>{member.squadGroup}</td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <label style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={member.optInResearchWarehouse}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          onMembersChange(
                            members.map((m) =>
                              m.id === member.id
                                ? { ...m, optInResearchWarehouse: checked }
                                : m
                            )
                          );
                        }}
                      />
                      <span>{member.optInResearchWarehouse ? 'Consenso attivo' : 'Escluso'}</span>
                    </label>
                  </td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>
                    <button
                      type="button"
                      onClick={() => onMembersChange(members.filter((m) => m.id !== member.id))}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0 0.6rem',
                        borderRadius: '6px',
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: 'transparent',
                        color: TEXT_SECONDARY_CONTRAST,
                        cursor: 'pointer',
                      }}
                    >
                      Rimuovi
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(onBack || onContinue) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          {onBack && (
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
              Torna a Verifica Aziendale &amp; Accesso
            </button>
          )}
          {onContinue && (
            <button
              type="button"
              disabled={members.length === 0}
              onClick={onContinue}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 1.25rem',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: members.length > 0 ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
                color: members.length > 0 ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                fontWeight: 600,
                cursor: members.length > 0 ? 'pointer' : 'not-allowed',
              }}
            >
              Configura permessi staff
            </button>
          )}
        </div>
      )}
    </section>
  );
};
