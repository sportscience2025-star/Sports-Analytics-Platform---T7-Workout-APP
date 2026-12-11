/**
 * src/features/catalog/ClubWorkgroupsManager.tsx
 * Gestione Workgroup Club per Reparto su partizione isolata Silo 2 (`silo2_club_bunker`)
 * per TASK-019B (FLOW-2C #14 - Tier 3 Elite Bunker):
 * - Selezione atleti reali dal roster `useAthleteContext().athletes` e ruoli staff
 * - Creazione gruppi di lavoro per reparto (`prima_squadra`, `primavera`, `riabilitazione`, `portieri`, `performance_lab`)
 * - Condivisione esercizio corrente con note tecniche sul workgroup selezionato
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * ADR-01 (solo `src/services/api/`) e ADR-04 (touch target >= 44px).
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  type UserRole,
} from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useOptionalAuth } from '../../hooks/useAuth';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
import {
  eliteClubCollabClient,
  type ClubDepartment,
  type ClubWorkgroup,
} from '../../services/api/elite-club-collab-client';
import { isApiGatewayError } from '../../services/api/contracts';

export const MIN_WORKGROUP_TOUCH_PX = MIN_TOUCH_TARGET_PX;
export const DEFAULT_CLUB_WORKGROUP_EXERCISE_ID = 'cli_01';
export const DEFAULT_CLUB_WORKGROUP_EXERCISE_NAME = 'Squat Biomeccanico Secret Vault 4K';
export const DEFAULT_CLUB_TENANT_CODE = 'T7-CLUB-BUNKER';
const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

const DEPARTMENT_LABELS: Readonly<Record<ClubDepartment, string>> = Object.freeze({
  prima_squadra: 'Prima Squadra',
  primavera: 'Primavera',
  riabilitazione: 'Riabilitazione & RTP',
  portieri: 'Area Portieri',
  performance_lab: 'Performance Lab',
});

const DEPARTMENT_OPTIONS: readonly ClubDepartment[] = Object.freeze([
  'prima_squadra',
  'primavera',
  'riabilitazione',
  'portieri',
  'performance_lab',
]);

const STAFF_ROLE_OPTIONS: readonly { readonly role: UserRole; readonly label: string }[] =
  Object.freeze([
    { role: 'head_coach', label: 'Head Coach' },
    { role: 'sc_coach', label: 'Head S&C' },
    { role: 'team_doctor', label: 'Medico Sociale' },
    { role: 'physiotherapist', label: 'Fisioterapista' },
    { role: 'match_analyst', label: 'Match Analyst' },
  ]);

export interface ClubWorkgroupsManagerProps {
  readonly exerciseId?: string;
  readonly exerciseName?: string;
  readonly clubId?: string;
}

/**
 * Restituisce l'etichetta leggibile associata al reparto club selezionato.
 *
 * @param department - Codice reparto del club
 * @returns Etichetta testuale per UI Dark Cockpit
 */
function formatDepartmentLabel(department: ClubDepartment): string {
  return DEPARTMENT_LABELS[department];
}

/**
 * Pannello di gestione Workgroup Club per Reparto con condivisione esercizi e note tecniche
 * persistite su Silo 2 Club Bunker (protetto da FeatureGate Tier 3).
 *
 * @param props - Esercizio corrente e identificativo opzionale del club
 * @returns Interfaccia Dark Cockpit di gestione workgroup per reparto
 */
export const ClubWorkgroupsManager: React.FC<ClubWorkgroupsManagerProps> = ({
  exerciseId = DEFAULT_CLUB_WORKGROUP_EXERCISE_ID,
  exerciseName = DEFAULT_CLUB_WORKGROUP_EXERCISE_NAME,
  clubId,
}) => {
  const { tier, role, dataSilo, isTier3 } = useTier();
  const auth = useOptionalAuth();
  const { roster, allAthletes, selectedTeam } = useAthleteContext();
  const availableAthletes = useMemo(
    () => (roster.length > 0 ? roster : allAthletes),
    [roster, allAthletes]
  );

  const resolvedClubId = clubId ?? selectedTeam?.clubCode ?? DEFAULT_CLUB_TENANT_CODE;
  const resolvedUserId = auth?.claims?.sub ?? `session_${role}_account`;

  const [workgroups, setWorkgroups] = useState<readonly ClubWorkgroup[]>([]);
  const [selectedDepartmentFilter, setSelectedDepartmentFilter] = useState<ClubDepartment | 'all'>('all');
  const [selectedWorkgroupId, setSelectedWorkgroupId] = useState<string>('');

  // Form creazione nuovo workgroup
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [newDepartment, setNewDepartment] = useState<ClubDepartment>('prima_squadra');
  const [selectedAthleteIds, setSelectedAthleteIds] = useState<readonly string[]>(() =>
    availableAthletes.slice(0, 2).map((ath) => ath.id)
  );
  const [selectedStaffRoles, setSelectedStaffRoles] = useState<readonly UserRole[]>([
    'head_coach',
    'sc_coach',
  ]);
  const [shareNotes, setShareNotes] = useState<string>('');
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isFirstTeamMountRef = useRef<boolean>(true);

  useEffect(() => {
    if (isFirstTeamMountRef.current) {
      isFirstTeamMountRef.current = false;
      return;
    }
    setSelectedAthleteIds(availableAthletes.slice(0, 2).map((ath) => ath.id));
    setSelectedWorkgroupId('');
    setStatusMessage(null);
    setErrorMessage(null);
  }, [selectedTeam?.id, roster, availableAthletes]);

  useEffect(() => {
    if (!isTier3 || dataSilo !== SILO2_CLUB_BUNKER) {
      return;
    }
    let active = true;
    eliteClubCollabClient
      .listWorkgroups({
        tier,
        siloPartition: dataSilo,
        clubId: resolvedClubId,
      })
      .then((res) => {
        if (!active) {
          return;
        }
        setWorkgroups(res.data);
        if (res.data.length > 0) {
          setSelectedWorkgroupId((prev) =>
            prev && res.data.some((wg) => wg.id === prev) ? prev : res.data[0].id
          );
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMessage(
            isApiGatewayError(err) ? err.message : 'Impossibile caricare i workgroup del club.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [isTier3, tier, dataSilo, resolvedClubId]);

  const filteredWorkgroups = useMemo(() => {
    if (selectedDepartmentFilter === 'all') {
      return workgroups;
    }
    return workgroups.filter((wg) => wg.department === selectedDepartmentFilter);
  }, [workgroups, selectedDepartmentFilter]);

  const activeWorkgroup = useMemo(
    () => workgroups.find((wg) => wg.id === selectedWorkgroupId) ?? filteredWorkgroups[0] ?? null,
    [workgroups, selectedWorkgroupId, filteredWorkgroups]
  );

  const toggleAthleteSelection = (athleteId: string): void => {
    setSelectedAthleteIds((prev) =>
      prev.includes(athleteId) ? prev.filter((id) => id !== athleteId) : [...prev, athleteId]
    );
  };

  const toggleRoleSelection = (staffRole: UserRole): void => {
    setSelectedStaffRoles((prev) =>
      prev.includes(staffRole) ? prev.filter((r) => r !== staffRole) : [...prev, staffRole]
    );
  };

  const handleCreateWorkgroup = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!newGroupName.trim()) {
      setErrorMessage('Inserire un nome valido per il nuovo workgroup di reparto.');
      return;
    }

    setIsBusy(true);
    try {
      const response = await eliteClubCollabClient.createWorkgroup({
        tier,
        siloPartition: dataSilo,
        clubId: resolvedClubId,
        name: newGroupName,
        department: newDepartment,
        memberAthleteIds: selectedAthleteIds,
        staffRoles: selectedStaffRoles.length > 0 ? selectedStaffRoles : [role],
        technicalNotes: shareNotes,
        userId: resolvedUserId,
      });

      setWorkgroups((prev) => [...prev, response.data]);
      setSelectedWorkgroupId(response.data.id);
      setNewGroupName('');
      setStatusMessage(
        `Workgroup "${response.data.name}" creato nel reparto ${formatDepartmentLabel(response.data.department)} (Silo 2).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore creazione workgroup Silo 2.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleShareExercise = async (): Promise<void> => {
    if (!activeWorkgroup) {
      setErrorMessage('Selezionare un workgroup prima di condividere l esercizio.');
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await eliteClubCollabClient.shareExerciseToWorkgroup({
        tier,
        siloPartition: dataSilo,
        clubId: resolvedClubId,
        workgroupId: activeWorkgroup.id,
        exerciseId,
        technicalNotes:
          shareNotes.trim() || `Protocollo condiviso: ${exerciseName} (${exerciseId})`,
        userId: resolvedUserId,
      });

      setWorkgroups((prev) =>
        prev.map((wg) => (wg.id === response.data.id ? response.data : wg))
      );
      setStatusMessage(
        `Esercizio "${exerciseName}" condiviso con "${response.data.name}" su Silo 2 Bunker.`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore condivisione esercizio al workgroup.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      blockedRoles={BUNKER_BLOCKED_ROLES}
      title="Club Workgroups per Reparto (Silo 2 Bunker)"
      description="La creazione di gruppi tecnico-sanitari per reparto e la condivisione di esercizi su Silo 2 sono riservate allo staff abilitato del piano Tier 3 Elite Club Bunker."
    >
      <section
        aria-label="Gestione Workgroup Club per Reparto"
        style={{
          background: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: TEXT_PRIMARY_CONTRAST,
        }}
      >
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, textTransform: 'uppercase', color: TEXT_PRIMARY_CONTRAST }}>
              Club Workgroups &amp; Condivisione Reparto
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              Partizione: <code>{dataSilo}</code> | Club: <code>{resolvedClubId}</code> | Target: <strong>{exerciseName}</strong>
            </p>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
            <span>Filtro Reparto</span>
            <select
              aria-label="Filtra workgroup per reparto"
              value={selectedDepartmentFilter}
              onChange={(e) => setSelectedDepartmentFilter(e.target.value as ClubDepartment | 'all')}
              style={{
                minHeight: MIN_WORKGROUP_TOUCH_PX,
                background: SURFACE_CARD_BG,
                color: TEXT_PRIMARY_CONTRAST,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.5rem',
                padding: '0 0.75rem',
              }}
            >
              <option value="all">Tutti i Reparti</option>
              {DEPARTMENT_OPTIONS.map((dept) => (
                <option key={dept} value={dept}>
                  {formatDepartmentLabel(dept)}
                </option>
              ))}
            </select>
          </label>
        </header>

        {/* Elenco Workgroup Attivi */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
            gap: '0.75rem',
          }}
        >
          {filteredWorkgroups.map((wg) => {
            const isSelected = activeWorkgroup?.id === wg.id;
            return (
              <button
                key={wg.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedWorkgroupId(wg.id)}
                style={{
                  minHeight: MIN_WORKGROUP_TOUCH_PX,
                  textAlign: 'left',
                  padding: '0.85rem',
                  borderRadius: '0.5rem',
                  background: isSelected ? SURFACE_SUBTLE_BG : SURFACE_CARD_BG,
                  border: isSelected ? `1px solid ${WARNING_TEXT_SAFE}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  color: TEXT_PRIMARY_CONTRAST,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.86rem' }}>{wg.name}</strong>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.15rem 0.45rem',
                      borderRadius: '4px',
                      background: WARNING_SURFACE_BG,
                      color: WARNING_TEXT_SAFE,
                    }}
                  >
                    {formatDepartmentLabel(wg.department)}
                  </span>
                </div>
                <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Atleti: {wg.memberAthleteIds.length} | Esercizi condivisi: {wg.sharedExerciseIds.length}
                </span>
                {wg.technicalNotes ? (
                  <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                    Note: {wg.technicalNotes}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Condivisione Esercizio Corrente sul Workgroup Selezionato */}
        <div
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: WARNING_TEXT_SAFE }}>
            Condivisione Esercizio su Reparto Selezionato
          </strong>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            <span>Note Tecniche &amp; Criteri Biomeccanici per lo Staff</span>
            <textarea
              rows={2}
              value={shareNotes}
              onChange={(e) => setShareNotes(e.target.value)}
              placeholder={`Indicazioni operative per ${exerciseName}...`}
              style={{
                background: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.375rem',
                padding: '0.5rem 0.65rem',
                fontSize: '0.82rem',
                resize: 'vertical',
              }}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={isBusy || !activeWorkgroup}
              onClick={() => void handleShareExercise()}
              style={{
                minHeight: MIN_WORKGROUP_TOUCH_PX,
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                border: 'none',
                background: activeWorkgroup ? WARNING_TEXT_SAFE : SURFACE_SUBTLE_BG,
                color: activeWorkgroup ? SURFACE_DARK_BG : TEXT_MUTED_SAFE,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: activeWorkgroup ? 'pointer' : 'not-allowed',
              }}
            >
              Condividi "{exerciseName}" al Reparto
            </button>
          </div>
        </div>

        {/* Form Creazione Nuovo Workgroup */}
        <form
          onSubmit={(e) => void handleCreateWorkgroup(e)}
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: TEXT_PRIMARY_CONTRAST }}>
            Crea Nuovo Workgroup per Reparto (Silo 2)
          </strong>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
              gap: '0.75rem',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              <span>Nome Gruppo di Lavoro</span>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Es. Gruppo Recupero Crociato"
                style={{
                  minHeight: MIN_WORKGROUP_TOUCH_PX,
                  background: SURFACE_DARK_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  borderRadius: '0.375rem',
                  padding: '0 0.65rem',
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              <span>Reparto Club</span>
              <select
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value as ClubDepartment)}
                style={{
                  minHeight: MIN_WORKGROUP_TOUCH_PX,
                  background: SURFACE_DARK_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  borderRadius: '0.375rem',
                  padding: '0 0.65rem',
                }}
              >
                {DEPARTMENT_OPTIONS.map((dept) => (
                  <option key={dept} value={dept}>
                    {formatDepartmentLabel(dept)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Selezione Atleti dal Roster Reale */}
          <div>
            <span style={{ display: 'block', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginBottom: '0.4rem' }}>
              Seleziona Atleti dal Roster ({selectedAthleteIds.length} selezionati)
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {availableAthletes.map((athlete) => {
                const checked = selectedAthleteIds.includes(athlete.id);
                return (
                  <button
                    key={athlete.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleAthleteSelection(athlete.id)}
                    style={{
                      minHeight: MIN_WORKGROUP_TOUCH_PX,
                      padding: '0.35rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: checked ? `1px solid ${INFO_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      background: checked ? INFO_SURFACE_BG : SURFACE_DARK_BG,
                      color: checked ? INFO_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {athlete.name} {athlete.surname}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selezione Ruoli Staff Autorizzati */}
          <div>
            <span style={{ display: 'block', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginBottom: '0.4rem' }}>
              Ruoli Staff Abilitati
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {STAFF_ROLE_OPTIONS.map((item) => {
                const checked = selectedStaffRoles.includes(item.role);
                return (
                  <button
                    key={item.role}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleRoleSelection(item.role)}
                    style={{
                      minHeight: MIN_WORKGROUP_TOUCH_PX,
                      padding: '0.35rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: checked ? `1px solid ${SUCCESS_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      background: checked ? SUCCESS_SURFACE_BG : SURFACE_DARK_BG,
                      color: checked ? SUCCESS_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              disabled={isBusy}
              style={{
                minHeight: MIN_WORKGROUP_TOUCH_PX,
                padding: '0.5rem 1.1rem',
                borderRadius: '0.5rem',
                border: 'none',
                background: INFO_TEXT_SAFE,
                color: SURFACE_DARK_BG,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: isBusy ? 'wait' : 'pointer',
              }}
            >
              Crea Workgroup Reparto
            </button>
          </div>
        </form>

        {statusMessage && (
          <div
            role="status"
            style={{
              background: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              background: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {errorMessage}
          </div>
        )}
      </section>
    </FeatureGate>
  );
};

export default ClubWorkgroupsManager;
