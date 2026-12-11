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

import React, { useMemo, useState } from 'react';
import type { Athlete, AthleticAvailabilityStatus, TacticalRole } from '../../types/athlete';
import {
  MAX_ATHLETES_TIER2,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_PRO,
} from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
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
} from '../../components/common/ui-state-utils';
import { RtpStatusTrafficLight } from './RtpStatusTrafficLight';
import { AthleteMedicalRecordDrawer } from './AthleteMedicalRecordDrawer';

export const ROSTER_VIEW_MAX_WIDTH_PX = 1280;
export const ROSTER_VIEW_PADDING_CSS = '1.25rem';

const ALL_FILTER_VALUE = 'ALL' as const;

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

  const canOpenEmr = canAccessMedicalRecord(role, hasClinicalLicense);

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
        const hay = `${item.fullName} ${item.tacticalRole} ${item.squadGroup}`.toLowerCase();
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
      title="Gestione Roster & Cartella Clinica EMR (Tier 2 Pro / Tier 3 Bunker)"
      description="Modulo riservato ai piani Pro Coach P.IVA (fino a 50 atleti su silo1_pro) ed Enterprise Bunker (silo2_club_bunker)."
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
              GESTIONE ROSTER & SEMAFORO RTP | PARTIZIONE {effectiveSilo.toUpperCase()}
            </span>
            <h1 style={{ margin: '0.2rem 0 0', fontSize: '1.25rem', color: TEXT_PRIMARY_CONTRAST }}>
              Rosa Atleti & Segregazione Cartella Clinica EMR
            </h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
              Vista amministrativa/sportiva separata dalle diagnosi mediche (GDPR Art. 9 & Art. 348 c.p.).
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
                ? `Capacita Tier 2 Pro: ${projection.items.length} / ${MAX_ATHLETES_TIER2} atleti`
                : `Rosa Enterprise Bunker: ${projection.items.length} atleti`}
            </span>
            <span
              style={{
                color: canOpenEmr ? SUCCESS_TEXT_SAFE : TEXT_MUTED_SAFE,
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              {canOpenEmr
                ? `Accesso EMR Abilitato (${role})`
                : `Accesso EMR Bloccato per ruolo ${role} (solo Semaforo RTP)`}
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
            Tetto Tier 2 raggiunto: visualizzati i primi {MAX_ATHLETES_TIER2} atleti su{' '}
            {projection.totalCount}. Aggiorna a Tier 3 Enterprise Bunker per roster illimitati.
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
                  {tacticalRole}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              aria-label="Filtra per disponibilita RTP"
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
              <option value={ALL_FILTER_VALUE}>Tutti gli Stati RTP</option>
              <option value="fit">Verde — fit (Disponibile)</option>
              <option value="caution">Giallo — caution (Differenziato)</option>
              <option value="rehab">Giallo — rehab (Limitazioni ROM)</option>
              <option value="injured">Rosso — injured (Indisponibile)</option>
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
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1rem', color: TEXT_PRIMARY_CONTRAST }}>
                        {athlete.fullName}
                      </h2>
                      <div style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginTop: '0.15rem' }}>
                        Ruolo: {athlete.tacticalRole} | Gruppo: {athlete.squadGroup}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.5rem',
                        borderRadius: '999px',
                        backgroundColor: SURFACE_SUBTLE_BG,
                        color: ACCENT_CYAN,
                      }}
                    >
                      {athlete.siloPartition}
                    </span>
                  </div>

                  <div>
                    <RtpStatusTrafficLight status={athlete.availabilityStatus as AthleticAvailabilityStatus} />
                  </div>

                  <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                    Contratto: {athlete.contractStatus.toUpperCase()} | Silo 3 Research:{' '}
                    {athlete.optInResearchWarehouse ? 'OPT-IN' : 'NO'}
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
                </article>
              );
            })}
          </div>
        </ViewStateContainer>

        <AthleteMedicalRecordDrawer
          isOpen={emrTargetAthlete !== null}
          athleteSummary={emrTargetAthlete}
          client={client}
          onClose={() => setEmrTargetAthlete(null)}
        />
      </div>
    </FeatureGate>
  );
};
