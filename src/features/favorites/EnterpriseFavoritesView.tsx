/**
 * src/features/favorites/EnterpriseFavoritesView.tsx
 * Hub Preferiti Enterprise All-in-One per club professionistici (Piano Club).
 *
 * Sicurezza e isolamento:
 * - Zero filtri clinici lato client: la segregazione del segreto medico avviene esclusivamente
 *   lato server (`FORCE ROW LEVEL SECURITY` / `RLS-Before-LLM`).
 * - Esegue il purge immediato dello storage locale (`athleteScopedStorage.purgeSessionStorage()`)
 *   e azzera lo stato in memoria ad ogni cambio ruolo per evitare qualsiasi permanenza di record
 *   sanitari nella sessione del browser.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import {
  enterpriseFavoritesClient,
  isRoleAuthorizedForClinicalRls,
  type EnterpriseFavoriteDomain,
  type EnterpriseFavoriteItem,
  type EnterpriseFavoriteScope,
  type EnterpriseFavoritesClient,
  type LtreeFolderNode,
} from '../../services/api/enterprise-favorites-client';
import {
  SENSITIVITY_CLINICAL,
  SILO2_CLUB_BUNKER,
  isBunkerStaffRole,
  type UserRole,
} from '../../types/tier';
import { TeamPinningSection } from './TeamPinningSection';
import { LtreeFolderTreeView } from './LtreeFolderTreeView';
import { HybridSearchBar } from './HybridSearchBar';

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_ID = 'active_club';

const DOMAIN_LABELS: Readonly<Record<EnterpriseFavoriteDomain, string>> = Object.freeze({
  video_4k: 'Video 4K',
  seasonal_program: 'Programma stagionale',
  data_analysis_readiness: 'Data Analisi e Readiness',
  scientific_source: 'Fonte scientifica',
  staff_rag_doc: 'Documento RAG',
  clinical_report: 'Referto sanitario',
});

export interface EnterpriseFavoritesViewProps {
  /** Client opzionale iniettabile per collaudi unitari. */
  readonly client?: EnterpriseFavoritesClient;
  /** Callback opzionale per upgrade dal fallback dei piani inferiori. */
  readonly onUpgradeClick?: () => void;
}

/**
 * Vista Enterprise All-in-One dei Preferiti del Club con doppio livello Personali / Team e Staff,
 * albero cartelle multi-livello, bacheca di fissaggio prioritario e ricerca ibrida server-side.
 */
export const EnterpriseFavoritesView: React.FC<EnterpriseFavoritesViewProps> = ({
  client = enterpriseFavoritesClient,
  onUpgradeClick,
}) => {
  const { selectedAthlete } = useAthleteContext();
  const { tier, role, dataSilo, isTier3 } = useTier();

  const userId = selectedAthlete?.id ?? 'active_user';
  const isClinicalRole = isRoleAuthorizedForClinicalRls(role);
  const canManageTeam = isBunkerStaffRole(role);
  const effectiveSilo = isTier3 ? SILO2_CLUB_BUNKER : dataSilo;

  const [scope, setScope] = useState<EnterpriseFavoriteScope>('TEAM_STAFF');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<EnterpriseFavoriteDomain | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchMode, setIsSearchMode] = useState<boolean>(false);

  const [trees, setTrees] = useState<readonly LtreeFolderNode[]>([]);
  const [pinnedItems, setPinnedItems] = useState<readonly EnterpriseFavoriteItem[]>([]);
  const [items, setItems] = useState<readonly EnterpriseFavoriteItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const prevRoleRef = useRef<UserRole>(role);

  const loadWorkspace = useCallback(async (): Promise<void> => {
    if (!isTier3) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await client.getWorkspace({
        tier,
        siloPartition: effectiveSilo,
        clubId: DEFAULT_CLUB_ID,
        userId,
        role,
        scope,
        treePath: selectedPath,
        domain: selectedDomain,
      });
      setTrees(response.data.trees);
      setPinnedItems(response.data.pinnedItems);
      setItems(response.data.items);
      setIsSearchMode(false);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Impossibile caricare i preferiti del club.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [client, effectiveSilo, isTier3, role, scope, selectedDomain, selectedPath, tier, userId]);

  // Purge immediato sessione e cache locale al cambio ruolo (GDPR Art. 9)
  useEffect(() => {
    if (prevRoleRef.current !== role) {
      prevRoleRef.current = role;
      setTrees([]);
      setPinnedItems([]);
      setItems([]);
      setSelectedPath(null);
      setSelectedDomain('all');
      setSearchQuery('');
      setIsSearchMode(false);
      void athleteScopedStorage.purgeSessionStorage().finally(() => {
        void loadWorkspace();
      });
      return;
    }
    void loadWorkspace();
  }, [loadWorkspace, role]);

  const handleHybridSearch = useCallback(async (): Promise<void> => {
    if (!isTier3) return;
    if (!searchQuery.trim()) {
      await loadWorkspace();
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await client.searchHybrid({
        tier,
        siloPartition: effectiveSilo,
        clubId: DEFAULT_CLUB_ID,
        userId,
        role,
        scope,
        query: searchQuery,
        treePath: selectedPath,
        domain: selectedDomain,
      });
      setItems(res.data.items);
      setIsSearchMode(true);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Errore durante la ricerca intelligente.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [client, effectiveSilo, isTier3, loadWorkspace, role, scope, searchQuery, selectedDomain, selectedPath, tier, userId]);

  const handleCreateSubfolder = useCallback(
    async (parentPath: string | null, label: string): Promise<void> => {
      await client.createTreeNode({
        tier,
        siloPartition: effectiveSilo,
        clubId: DEFAULT_CLUB_ID,
        userId,
        role,
        scope,
        parentPath,
        label,
      });
      setStatusMessage(`Cartella "${label}" creata con successo.`);
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, role, scope, tier, userId]
  );

  const handleTogglePin = useCallback(
    async (item: EnterpriseFavoriteItem): Promise<void> => {
      try {
        await client.toggleTeamPin({
          tier,
          siloPartition: effectiveSilo,
          clubId: DEFAULT_CLUB_ID,
          userId,
          role,
          scope,
          bookmarkId: item.bookmarkId,
          isPinned: !item.isPinned,
        });
        setStatusMessage(
          item.isPinned ? 'Fissaggio rimosso.' : 'Elemento fissato in evidenza per il team.'
        );
        await loadWorkspace();
      } catch (error: unknown) {
        setErrorMessage(error instanceof Error ? error.message : 'Operazione non riuscita.');
      }
    },
    [client, effectiveSilo, loadWorkspace, role, scope, tier, userId]
  );

  const handleDeleteItem = useCallback(
    async (bookmarkId: string): Promise<void> => {
      await client.deleteItem({
        tier,
        siloPartition: effectiveSilo,
        clubId: DEFAULT_CLUB_ID,
        userId,
        role,
        scope,
        bookmarkId,
      });
      setStatusMessage('Elemento rimosso dai preferiti.');
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, role, scope, tier, userId]
  );

  const handleOpenItem = useCallback((item: EnterpriseFavoriteItem): void => {
    if (typeof window !== 'undefined' && item.targetHash) {
      window.location.hash = item.targetHash;
    }
  }, []);

  const handleResetFilters = useCallback((): void => {
    setSearchQuery('');
    setSelectedDomain('all');
    setSelectedPath(null);
    setIsSearchMode(false);
  }, []);

  const viewState = isLoading ? 'loading' : items.length === 0 ? 'empty' : 'populated';

  return (
    <FeatureGate
      requiredTier="tier3"
      title="Preferiti del Club All-in-One"
      description="Bacheca di squadra con elementi fissati in alto, cartelle gerarchiche multi-livello, ricerca intelligente e tutela automatica del segreto medico."
      onUpgradeClick={onUpgradeClick}
    >
      <div className="favorites-view-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Header */}
        <section
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            borderBottom: '1px solid var(--border, #1f293d)',
            paddingBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  background: 'rgba(99, 102, 241, 0.18)',
                  color: '#a5b4fc',
                  border: '1px solid rgba(99, 102, 241, 0.35)',
                }}
              >
                HUB DEL CLUB
              </span>
              <span
                className="results-counter-pill"
                style={{
                  fontSize: '0.8rem',
                  color: '#94a3b8',
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                }}
              >
                <strong style={{ color: '#e2e8f0' }}>{items.length}</strong>{' '}
                {items.length === 1 ? 'contenuto visibile' : 'contenuti visibili'}
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#f1f5f9' }}>
              Preferiti
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#94a3b8' }}>
              Video 4K, programmi stagionali, report di Data Analisi, fonti scientifiche e documenti di staff organizzati per livello di accesso.
            </p>
          </div>

          <div role="tablist" aria-label="Livello preferiti" style={{ display: 'inline-flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {(
              [
                { id: 'TEAM_STAFF', label: 'Team e staff' },
                { id: 'PERSONAL', label: 'Personali' },
              ] as const
            ).map((tab) => {
              const active = scope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setScope(tab.id);
                    setSelectedPath(null);
                  }}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    border: active
                      ? '1px solid rgba(56, 189, 248, 0.65)'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                    background: active
                      ? 'rgba(56, 189, 248, 0.2)'
                      : 'rgba(15, 23, 42, 0.72)',
                    color: active ? '#e0f2fe' : '#cbd5e1',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </section>

        {statusMessage && (
          <div role="status" aria-live="polite" style={{ padding: '0.75rem 1rem', borderRadius: '0.55rem', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '0.82rem' }}>
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div role="alert" style={{ padding: '0.75rem 1rem', borderRadius: '0.55rem', background: 'rgba(244, 63, 94, 0.14)', border: '1px solid rgba(244, 63, 94, 0.4)', color: '#fda4af', fontSize: '0.82rem' }}>
            {errorMessage}
          </div>
        )}

        {/* Bacheca Team Pinning prioritaria */}
        {scope === 'TEAM_STAFF' && !isSearchMode && (
          <TeamPinningSection
            pinnedItems={pinnedItems}
            canManagePins={canManageTeam}
            onOpenItem={handleOpenItem}
            onTogglePin={(item) => {
              void handleTogglePin(item);
            }}
          />
        )}

        {/* Barra di ricerca ibrida */}
        <HybridSearchBar
          query={searchQuery}
          selectedDomain={selectedDomain}
          isClinicalRole={isClinicalRole}
          isSearching={isLoading && isSearchMode}
          onQueryChange={setSearchQuery}
          onDomainChange={setSelectedDomain}
          onSubmitSearch={() => {
            void handleHybridSearch();
          }}
          onReset={handleResetFilters}
        />

        {/* Layout responsive albero cartelle + lista contenuti */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
            gap: '1.15rem',
            alignItems: 'start',
          }}
        >
          <div style={{ maxWidth: '340px', width: '100%' }}>
            <LtreeFolderTreeView
              nodes={trees}
              selectedPath={selectedPath}
              canCreateFolders={scope === 'PERSONAL' || canManageTeam}
              onSelectPath={setSelectedPath}
              onCreateSubfolder={handleCreateSubfolder}
            />
          </div>

          <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
            <ViewStateContainer
              state={viewState}
              populatedAriaLabel="Contenuti salvati nei preferiti del club"
              loadingProps={{ label: 'Caricamento contenuti autorizzati...' }}
              emptyProps={{
                title: isSearchMode
                  ? 'Nessun risultato corrispondente'
                  : 'Nessun contenuto in questa cartella',
                description: isSearchMode
                  ? 'Prova a modificare la richiesta di ricerca o i filtri di categoria.'
                  : 'Salva video 4K, programmi stagionali, report o fonti per renderli disponibili in questa sezione.',
                actionLabel: 'Mostra tutti',
                onAction: handleResetFilters,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
                  gap: '0.95rem',
                }}
              >
                {items.map((item) => {
                  const isClinical = item.sensitivityClass === SENSITIVITY_CLINICAL;
                  return (
                    <article
                      key={item.bookmarkId}
                      style={{
                        background: '#111827',
                        border: isClinical
                          ? '1px solid rgba(245, 158, 11, 0.45)'
                          : '1px solid #1f293d',
                        borderRadius: '0.65rem',
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.7rem',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: '#818cf8' }}>
                            {DOMAIN_LABELS[item.domain]}
                          </span>
                          {item.isPinned && (
                            <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#38bdf8' }}>
                              Fissato
                            </span>
                          )}
                          {isClinical && (
                            <span
                              style={{
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                padding: '0.1rem 0.42rem',
                                borderRadius: '999px',
                                background: 'rgba(245, 158, 11, 0.16)',
                                color: '#fbbf24',
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                              }}
                            >
                              Area sanitaria
                            </span>
                          )}
                        </div>
                        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc', lineHeight: 1.35 }}>
                          {item.title}
                        </h4>
                        {item.subtitle && (
                          <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.45 }}>
                            {item.subtitle}
                          </p>
                        )}
                        {item.tags.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                            {item.tags.map((tag) => (
                              <span
                                key={tag}
                                style={{
                                  fontSize: '0.68rem',
                                  padding: '0.1rem 0.42rem',
                                  borderRadius: '999px',
                                  background: 'rgba(255,255,255,0.05)',
                                  color: '#cbd5e1',
                                }}
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', borderTop: '1px solid #1f293d', paddingTop: '0.65rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenItem(item)}
                          style={{
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.4rem 0.85rem',
                            borderRadius: '0.45rem',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#e0f2fe',
                            fontSize: '0.76rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            boxSizing: 'border-box',
                          }}
                        >
                          Apri
                        </button>
                        {scope === 'TEAM_STAFF' && canManageTeam && (
                          <button
                            type="button"
                            onClick={() => {
                              void handleTogglePin(item);
                            }}
                            style={{
                              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                              padding: '0.4rem 0.85rem',
                              borderRadius: '0.45rem',
                              border: '1px solid #334155',
                              background: 'transparent',
                              color: '#cbd5e1',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              boxSizing: 'border-box',
                            }}
                          >
                            {item.isPinned ? 'Rimuovi fissaggio' : 'Fissa in alto'}
                          </button>
                        )}
                        {(scope === 'PERSONAL' || canManageTeam) && (
                          <button
                            type="button"
                            onClick={() => {
                              void handleDeleteItem(item.bookmarkId);
                            }}
                            style={{
                              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                              padding: '0.4rem 0.85rem',
                              borderRadius: '0.45rem',
                              border: '1px solid rgba(244, 63, 94, 0.4)',
                              background: 'transparent',
                              color: '#fda4af',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              boxSizing: 'border-box',
                            }}
                          >
                            Rimuovi
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </ViewStateContainer>
          </div>
        </div>
      </div>
    </FeatureGate>
  );
};
