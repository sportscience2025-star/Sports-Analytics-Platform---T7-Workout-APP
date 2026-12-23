/**
 * src/features/roster/RosterListView.tsx
 * Vista master Gestione Roster, Cartella Clinica EMR & Semaforo RTP (TASK-014):
 * - Accessibile sia a Tier 2 Pro (cap MAX_ATHLETES_TIER2 = 50 su silo1_pro)
 *   sia a Tier 3 Enterprise Bunker (silo2_club_bunker) tramite FeatureGate
 * - Usa ViewStateContainer a 4 stati UI e si integra con useAthleteContext()
 * - Separa rigorosamente Vista Amministrativa/Operativa (AthletePublicRosterSummary)
 *   dalla Cartella Clinica EMR riservata esclusivamente allo staff sanitario abilitato
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Athlete, AthleticAvailabilityStatus, TacticalRole } from '../../types/athlete';
import {
  MAX_ATHLETES_TIER2,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type UserRole,
} from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer, type ViewStateStatus } from '../../components/common/ViewStateContainer';
import {
  canAccessMedicalRecord,
  createRosterEmrClient,
  type AthletePublicRosterSummary,
  type RosterEmrClient,
} from '../../services/api/roster-emr-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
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
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { RtpStatusTrafficLight } from './RtpStatusTrafficLight';
import { AthleteMedicalRecordDrawer } from './AthleteMedicalRecordDrawer';
import {
  formatAvailabilityStatusLabel,
  formatContractStatusLabel,
  formatSquadGroupLabel,
  formatTacticalRoleLabel,
  formatUserRoleLabel,
} from './role-labels';

export const ROSTER_VIEW_MAX_WIDTH_PX = 1280;
export const ROSTER_VIEW_PADDING_CSS = '1.25rem';

const ALL_FILTER_VALUE = 'ALL' as const;
const ROSTER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

interface RosterQuickJumpTarget {
  readonly id: 'programming' | 'analysis' | 'calendar' | 'readiness';
  readonly label: string;
  readonly hash: string;
  readonly tier3Only?: boolean;
}

const ROSTER_QUICK_JUMP_TARGETS: readonly RosterQuickJumpTarget[] = Object.freeze([
  { id: 'programming', label: 'Programmazione', hash: '#programmazione' },
  { id: 'analysis', label: 'Analisi', hash: '#analisi' },
  { id: 'calendar', label: 'Calendario', hash: '#calendario' },
  { id: 'readiness', label: 'Readiness', hash: '#readiness', tier3Only: true },
]);

/**
 * Estrae l'eventuale parametro `?emr=<athleteId>` dall'hash URL corrente.
 *
 * @returns ID atleta richiesto oppure null se assente
 */
function parseEmrQueryFromHash(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const hash = window.location.hash || '';
  const queryIdx = hash.indexOf('?');
  if (queryIdx < 0) {
    return null;
  }
  const params = new URLSearchParams(hash.slice(queryIdx + 1));
  const emrId = params.get('emr');
  return emrId && emrId.trim().length > 0 ? emrId.trim() : null;
}

export interface RosterListViewProps {
  /** Override opzionale dello stato 4-stati UI per test/storybook. */
  readonly viewStateOverride?: ViewStateStatus;
  /** Override opzionale della lista atleti (default: `useAthleteContext().roster`). */
  readonly rosterOverride?: readonly Athlete[];
  /** Client API opzionale Roster/EMR. */
  readonly clientOverride?: RosterEmrClient;
}

/**
 * Vista principale Gestione Roster con separazione Amministrativa vs EMR Clinico (GDPR Art. 9).
 *
 * @param props - Eventuali override deterministici di stato, lista o client
 * @returns Pagina Dark Cockpit protetta da FeatureGate Tier 2/3 e ViewStateContainer
 */
export const RosterListView: React.FC<RosterListViewProps> = ({
  viewStateOverride,
  rosterOverride,
  clientOverride,
}) => {
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const { roster: contextRoster, selectedAthleteId, selectAthleteAndMode } = useAthleteContext();

  const client = useMemo(
    () => clientOverride ?? createRosterEmrClient(),
    [clientOverride]
  );

  const effectiveRoster = rosterOverride ?? contextRoster;
  const effectiveSilo =
    tier === TIER_LEVEL_PRO ? SILO1_PRO : dataSilo === SILO2_CLUB_BUNKER ? SILO2_CLUB_BUNKER : dataSilo;

  const projection = useMemo(
    () => client.projectPublicRoster(effectiveRoster, tier, effectiveSilo),
    [client, effectiveRoster, effectiveSilo, tier]
  );

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>(ALL_FILTER_VALUE);
  const [statusFilter, setStatusFilter] = useState<string>(ALL_FILTER_VALUE);
  const [emrTargetAthlete, setEmrTargetAthlete] = useState<AthletePublicRosterSummary | null>(null);
  const [focusedQuickJumpId, setFocusedQuickJumpId] = useState<string | null>(null);

  const canOpenEmr = canAccessMedicalRecord(role, hasClinicalLicense);
  const canShowQuickJumps = role !== 'athlete' && role !== 'researcher';

  const quickJumpTargets = useMemo(
    () =>
      ROSTER_QUICK_JUMP_TARGETS.filter(
        (target) => !target.tier3Only || tier === TIER_LEVEL_ELITE
      ),
    [tier]
  );

  /**
   * Sincronizza l'atleta nel contesto globale e naviga verso il modulo scelto.
   *
   * @param athleteId - Identificativo dell'atleta selezionato
   * @param targetHash - Hash del modulo di destinazione
   */
  const handleQuickJump = useCallback(
    (athleteId: string, targetHash: string): void => {
      selectAthleteAndMode(athleteId);
      if (typeof window !== 'undefined') {
        window.location.hash = targetHash;
      }
    },
    [selectAthleteAndMode]
  );

  const handleQuickJumpFocus = useCallback(
    (controlId: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedQuickJumpId(controlId);
      }
    },
    []
  );

  const handleQuickJumpBlur = useCallback((): void => {
    setFocusedQuickJumpId(null);
  }, []);

  useEffect(() => {
    const syncEmrFromHash = (): void => {
      const emrAthleteId = parseEmrQueryFromHash();
      if (!emrAthleteId) {
        return;
      }
      const target = projection.items.find((item) => item.athleteId === emrAthleteId);
      if (target) {
        setEmrTargetAthlete(target);
      }
    };

    syncEmrFromHash();
    if (typeof window === 'undefined') {
      return;
    }
    window.addEventListener('hashchange', syncEmrFromHash);
    return () => {
      window.removeEventListener('hashchange', syncEmrFromHash);
    };
  }, [projection.items]);

  const handleCloseEmrDrawer = useCallback((): void => {
    setEmrTargetAthlete(null);
    if (typeof window !== 'undefined' && window.location.hash.includes('emr=')) {
      const baseHash = window.location.hash.split('?')[0] || '#roster';
      window.location.hash = baseHash;
    }
  }, []);

  const availableRoles = useMemo(() => {
    const roles = new Set<TacticalRole>();
    for (const item of projection.items) {
      roles.add(item.tacticalRole);
    }
    return Array.from(roles);
  }, [projection.items]);

  const filteredItems = useMemo(() => {
    const cleanQuery = searchQuery.trim().toLowerCase();
    return projection.items.filter((item) => {
      if (roleFilter !== ALL_FILTER_VALUE && item.tacticalRole !== roleFilter) {
        return false;
      }
      if (statusFilter !== ALL_FILTER_VALUE && item.availabilityStatus !== statusFilter) {
        return false;
      }
      if (cleanQuery.length > 0) {
        const roleLabel = formatTacticalRoleLabel(item.tacticalRole);
        const hay = `${item.fullName} ${roleLabel} ${item.squadGroup}`.toLowerCase();
        if (!hay.includes(cleanQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [projection.items, roleFilter, searchQuery, statusFilter]);

  const resolvedViewState: ViewStateStatus =
    viewStateOverride ?? (projection.items.length === 0 ? 'empty' : 'populated');

  return (
    <FeatureGate
      moduleId="roster"
      requiredTier="tier2"
      blockedRoles={ROSTER_BLOCKED_ROLES}
      title="Atleti e cartella clinica"
      description="Modulo riservato allo staff autorizzato dei piani Professionisti e Club per la gestione del roster e della cartella clinica protetta."
    >
      <div
        style={{
          width: '100%',
          maxWidth: `${ROSTER_VIEW_MAX_WIDTH_PX}px`,
          margin: '0 auto',
          padding: ROSTER_VIEW_PADDING_CSS,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Header Operativo & Cap Multi-Tenant */}
        <header
          style={{
            padding: '1rem 1.15rem',
            borderRadius: '16px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.85rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
              GESTIONE ROSA ATLETI &amp; SEMAFORO DISPONIBILITÀ
            </span>
            <h1 style={{ margin: '0.2rem 0 0', fontSize: '1.25rem', color: TEXT_PRIMARY_CONTRAST }}>
              Atleti e cartella clinica
            </h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
              Vista operativa separata dai referti medici riservati (GDPR Art. 9 &amp; Art. 348 c.p.).
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: '0.25rem',
              fontSize: '0.8rem',
            }}
          >
            <span style={{ color: TEXT_PRIMARY_CONTRAST, fontWeight: 700 }}>
              {tier === TIER_LEVEL_PRO
                ? `Capacità Piano Pro: ${projection.items.length} / ${MAX_ATHLETES_TIER2} atleti`
                : `Rosa Club: ${projection.items.length} atleti`}
            </span>
            <span
              style={{
                color: canOpenEmr ? SUCCESS_TEXT_SAFE : TEXT_MUTED_SAFE,
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              {canOpenEmr
                ? `Accesso Cartella Clinica Abilitato (${formatUserRoleLabel(role)})`
                : `Accesso Cartella Clinica Riservato (${formatUserRoleLabel(role)}: solo semaforo disponibilità)`}
            </span>
          </div>
        </header>

        {projection.capExceeded && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              backgroundColor: WARNING_SURFACE_BG,
              border: `1px solid ${WARNING_BORDER_COLOR}`,
              color: WARNING_TEXT_SAFE,
              fontSize: '0.85rem',
            }}
          >
            Tetto del piano Pro raggiunto: visualizzati i primi {MAX_ATHLETES_TIER2} atleti su{' '}
            {projection.totalCount}. Passa al piano Elite Club per roster illimitati.
          </div>
        )}

        <ViewStateContainer
          state={resolvedViewState}
          emptyProps={{
            title: 'Nessun atleta presente nel roster',
            description:
              'Aggiungi o importa atleti nella tua squadra per visualizzare il Semaforo RTP e gestire i profili.',
          }}
        >
          {/* Barra Filtri */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '0.65rem',
              padding: '0.85rem',
              borderRadius: '14px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <input
              type="search"
              value={searchQuery}
              placeholder="Cerca atleta, ruolo o gruppo..."
              aria-label="Cerca atleta nel roster"
              onChange={(event) => setSearchQuery(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />

            <select
              value={roleFilter}
              aria-label="Filtra per ruolo tattico"
              onChange={(event) => setRoleFilter(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <option value={ALL_FILTER_VALUE}>Tutti i Ruoli Tattici</option>
              {availableRoles.map((tacticalRole) => (
                <option key={tacticalRole} value={tacticalRole}>
                  {formatTacticalRoleLabel(tacticalRole)}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              aria-label="Filtra per disponibilità RTP"
              onChange={(event) => setStatusFilter(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <option value={ALL_FILTER_VALUE}>Tutti gli Stati di Disponibilità</option>
              <option value="fit">Verde — Disponibile</option>
              <option value="caution">Giallo — Lavoro differenziato</option>
              <option value="rehab">Giallo — Limitazioni ROM</option>
              <option value="injured">Rosso — Indisponibile</option>
            </select>
          </div>

          {/* Lista Card / Tabella Roster */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(290px, 100%), 1fr))',
              gap: '0.85rem',
            }}
          >
            {filteredItems.map((athlete) => {
              const isSelected = athlete.athleteId === selectedAthleteId;
              return (
                <article
                  key={athlete.athleteId}
                  style={{
                    padding: '1rem',
                    borderRadius: '14px',
                    backgroundColor: SURFACE_CARD_BG,
                    border: `1px solid ${isSelected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                    minWidth: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: '1rem', color: TEXT_PRIMARY_CONTRAST, overflowWrap: 'anywhere' }}>
                        {athlete.fullName}
                      </h2>
                      <div style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginTop: '0.15rem', overflowWrap: 'anywhere' }}>
                        Ruolo: {formatTacticalRoleLabel(athlete.tacticalRole)} | Gruppo: {formatSquadGroupLabel(athlete.squadGroup)}
                      </div>
                    </div>
                  </div>

                  <div style={{ minWidth: 0, maxWidth: '100%' }}>
                    <RtpStatusTrafficLight status={athlete.availabilityStatus as AthleticAvailabilityStatus} />
                  </div>

                  <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                    Contratto: {formatContractStatusLabel(athlete.contractStatus)} | Ricerca scientifica anonima:{' '}
                    {athlete.optInResearchWarehouse ? 'Consenso attivo' : 'Non attivo'}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginTop: 'auto',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => selectAthleteAndMode(athlete.athleteId)}
                      style={{
                        flex: '1 1 120px',
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0 0.75rem',
                        borderRadius: '10px',
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.16)' : SURFACE_SUBTLE_BG,
                        color: TEXT_PRIMARY_CONTRAST,
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {isSelected ? 'Atleta Selezionato' : 'Seleziona Atleta'}
                    </button>

                    {canOpenEmr ? (
                      <button
                        type="button"
                        onClick={() => setEmrTargetAthlete(athlete)}
                        style={{
                          flex: '1 1 140px',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0 0.75rem',
                          borderRadius: '10px',
                          border: 'none',
                          backgroundColor: ACCENT_INDIGO,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Apri Cartella Clinica EMR
                      </button>
                    ) : (
                      <span
                        style={{
                          flex: '1 1 140px',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0 0.75rem',
                          borderRadius: '10px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_DARK_BG,
                          color: TEXT_MUTED_SAFE,
                          fontSize: '0.75rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        EMR Riservato Staff Sanitario (Art. 9)
                      </span>
                    )}
                  </div>

                  {isSelected && canShowQuickJumps && (
                    <div
                      role="group"
                      aria-label={`Azioni rapide per ${athlete.fullName}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.45rem',
                        paddingTop: '0.55rem',
                        borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      }}
                    >
                      {quickJumpTargets.map((target) => {
                        const focusKey = `roster-jump-${athlete.athleteId}-${target.id}`;
                        return (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => handleQuickJump(athlete.athleteId, target.hash)}
                            onFocus={(e) => handleQuickJumpFocus(focusKey, e)}
                            onBlur={handleQuickJumpBlur}
                            style={{
                              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                              padding: '0.35rem 0.8rem',
                              borderRadius: '999px',
                              border: `1px solid ${INFO_BORDER_COLOR}`,
                              backgroundColor: INFO_SURFACE_BG,
                              color: ACCENT_CYAN,
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              ...getCommonFocusStyle(focusedQuickJumpId === focusKey),
                            }}
                          >
                            {target.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </ViewStateContainer>

        <AthleteMedicalRecordDrawer
          isOpen={emrTargetAthlete !== null}
          athleteSummary={emrTargetAthlete}
          client={client}
          onClose={handleCloseEmrDrawer}
        />
      </div>
    </FeatureGate>
  );
};
