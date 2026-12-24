/**
 * src/features/sources/SourcesView.tsx
 * Visualizzatore completo della Libreria Evidenze Scientifiche (322 fonti peer-reviewed).
 * Integrato con `useTier()` (vista Open Access in Tier 1 vs metadati completi PMID/CEBM in Tier 2/3)
 * e `ViewStateContainer` (4 stati UI).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Zero numeri magici, costanti in MAIUSCOLO.
 * - Regola 04: Rigore scientifico CEBM, PMID reali e Open Access verificati.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { scientificSources } from '../../data/sources';
import { useTier } from '../../hooks/useTier';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { TierUpgradeModal } from '../../components/layout/TierUpgradeModal';
import type { CanonicalModuleItem } from '../../components/layout/navigation-config';
import type { ScientificSourceRecord } from '../../types/sources';
import { PaperDetailModal } from './PaperDetailModal';
import { StudyAreaDigitalDesk } from './StudyAreaDigitalDesk';
import { ScientificCommissionSubmissionModal } from './ScientificCommissionSubmissionModal';
import { CebmQualityBadges } from './CebmQualityBadges';
import { WeeklyScientificBulletin } from './WeeklyScientificBulletin';
import {
  DEFAULT_SOURCES_FILTER_STATE,
  SourcesFilterBar,
  extractSourceFilterOptions,
  filterScientificSources,
  type SourcesFilterState,
} from './SourcesFilterBar';

type SourcesWorkspaceMode = 'archive' | 'bulletin' | 'study_area';

const PAGE_SIZE = 18;
const MAX_CARD_MUSCLE_CHIPS = 2;
const PAPER_QUERY_PARAM = 'paper';
const SOURCES_BASE_HASH = '#fonti';
const MISSING_PAPER_NOTICE =
  "La pubblicazione richiesta non è disponibile nell'archivio attivo o nel piano corrente.";

/**
 * Estrae in modo sicuro il parametro query `paper` dall'hash URL (es. `#fonti?paper=id`).
 * @param hash Stringa hash corrente del browser
 * @returns Identificativo della fonte richiesto oppure `null` se assente
 */
function extractPaperIdFromHash(hash: string): string | null {
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) {
    return null;
  }
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  const rawId = params.get(PAPER_QUERY_PARAM)?.trim() ?? '';
  return rawId.length > 0 ? rawId : null;
}

/**
 * Rimuove il parametro query `paper` dall'hash URL corrente senza ricaricare la pagina.
 */
function clearPaperQueryFromHash(): void {
  if (typeof window === 'undefined') {
    return;
  }
  const baseHash = window.location.hash.split('?')[0].trim() || SOURCES_BASE_HASH;
  if (window.location.hash !== baseHash) {
    window.history.replaceState(null, '', baseHash);
  }
}

const SOURCES_PRO_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'sources',
  label: 'Archivio Completo 322 Fonti & Metadati CEBM',
  shortLabel: 'Fonti Pro',
  hash: '#sources',
  description:
    'Sblocca tutte le 322 pubblicazioni peer-reviewed indicizzate con classificazione Oxford CEBM, PMID PubMed e sintesi applicative.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Accesso completo a tutte le 322 evidenze scientifiche peer-reviewed',
    'Badge di affidabilità metodologica Oxford CEBM (1a-5) e PMID diretto',
    'Correlazione automatica nei piani di periodizzazione clinica e VBT',
  ]),
};

/**
 * View principale del modulo Libreria Fonti Scientifiche.
 */
export const SourcesView: React.FC = () => {
  const { isTier1, isTier3 } = useTier();
  const [filterState, setFilterState] = useState<SourcesFilterState>(DEFAULT_SOURCES_FILTER_STATE);
  const [selectedSource, setSelectedSource] = useState<ScientificSourceRecord | null>(null);
  const [page, setPage] = useState<number>(1);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);
  const [missingPaperNotice, setMissingPaperNotice] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<SourcesWorkspaceMode>('archive');
  const [activeStudySource, setActiveStudySource] = useState<ScientificSourceRecord | null>(null);
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState<boolean>(false);

  // In Tier 1 espone esclusivamente le fonti Open Access verificate in sola lettura (NO AI, NO RAG)
  const tierScopedSources = useMemo<ScientificSourceRecord[]>(() => {
    if (isTier1) {
      return scientificSources.filter((src) => src.isOpenAccess === true);
    }
    return scientificSources;
  }, [isTier1]);

  const filterOptions = useMemo(
    () => extractSourceFilterOptions(tierScopedSources),
    [tierScopedSources]
  );

  const filteredSources = useMemo<ScientificSourceRecord[]>(
    () => filterScientificSources(tierScopedSources, filterState),
    [tierScopedSources, filterState]
  );

  const totalPages = Math.max(1, Math.ceil(filteredSources.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedSources = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSources.slice(start, start + PAGE_SIZE);
  }, [filteredSources, safePage]);

  const handleFilterChange = useCallback((nextState: SourcesFilterState): void => {
    setFilterState(nextState);
    setPage(1);
  }, []);

  const handleResetFilters = useCallback((): void => {
    setFilterState(DEFAULT_SOURCES_FILTER_STATE);
    setPage(1);
  }, []);

  /**
   * Risolve il deep-link `?paper=<id>` aprendo la modale sullo studio corrispondente
   * oppure mostrando un avviso discreto senza esporre identificativi tecnici.
   */
  const syncPaperFromHash = useCallback((): void => {
    if (typeof window === 'undefined') {
      return;
    }
    const requestedPaperId = extractPaperIdFromHash(window.location.hash);
    if (!requestedPaperId) {
      return;
    }
    const matchedSource = tierScopedSources.find((src) => src.id === requestedPaperId);
    if (matchedSource) {
      setMissingPaperNotice(null);
      setSelectedSource(matchedSource);
      return;
    }
    // Fonte assente o non accessibile nel piano corrente: chiude in sicurezza senza esporre l'ID
    setSelectedSource(null);
    setMissingPaperNotice(MISSING_PAPER_NOTICE);
    clearPaperQueryFromHash();
  }, [tierScopedSources]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    syncPaperFromHash();
    window.addEventListener('hashchange', syncPaperFromHash);
    return () => {
      window.removeEventListener('hashchange', syncPaperFromHash);
    };
  }, [syncPaperFromHash]);

  const handleClosePaperModal = useCallback((): void => {
    setSelectedSource(null);
    if (typeof window !== 'undefined' && extractPaperIdFromHash(window.location.hash) !== null) {
      clearPaperQueryFromHash();
    }
  }, []);

  const handleOpenInStudyArea = useCallback((paper: ScientificSourceRecord): void => {
    setActiveStudySource(paper);
    setSelectedSource(null);
    setWorkspaceMode('study_area');
    if (typeof window !== 'undefined' && extractPaperIdFromHash(window.location.hash) !== null) {
      clearPaperQueryFromHash();
    }
  }, []);

  const effectiveWorkspaceMode: SourcesWorkspaceMode = isTier1 ? 'archive' : workspaceMode;
  const viewState = filteredSources.length === 0 ? 'empty' : 'populated';

  return (
    <div className="sources-view-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header Modulo */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                background: 'rgba(99, 102, 241, 0.15)',
                color: '#818cf8',
                border: '1px solid rgba(99, 102, 241, 0.3)',
              }}
            >
              {isTier1 ? 'SELEZIONE OPEN ACCESS' : 'EVIDENZE PEER-REVIEWED'}
            </span>
            <span
              className="results-counter-pill"
              style={{
                fontSize: '0.8rem',
                color: 'var(--text-secondary, #94a3b8)',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              <strong style={{ color: 'var(--text-primary, #f1f5f9)' }}>{tierScopedSources.length}</strong>{' '}
              {isTier1 ? `fonti Open Access (su ${scientificSources.length} totali)` : 'studi indicizzati'}
            </span>
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #f1f5f9)' }}>
            Fonti scientifiche
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
            Repository di pubblicazioni peer-reviewed, RCT e metanalisi per la prescrizione dell&apos;allenamento evidence-based.
          </p>
        </div>
      </section>

      {/* FeatureGate esplicito per Schede di Sintesi Premium & Area Studio (Piano Pro+) vs Solo Open Access Piano Base */}
      <FeatureGate
        requiredTier="tier2"
        title="Schede di Sintesi Premium & Area Studio Digitale"
        description={`Accedi alle ${scientificSources.length} pubblicazioni complete con classificazione Oxford CEBM, PMID, Schede di Sintesi e Area Studio offline.`}
        onUpgradeClick={() => setIsUpgradeModalOpen(true)}
        fallback={
          <section
            role="region"
            aria-label="Informazioni accesso fonti Piano Base"
            style={{
              background: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              borderRadius: '0.75rem',
              padding: '0.95rem 1.25rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: '1 1 280px' }}>
              <strong style={{ fontSize: '0.85rem', color: '#38bdf8' }}>
                Piano Base (SOLO STUDIO, NO AI): {tierScopedSources.length} studi Open Access gratuiti
              </strong>
              <span style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                Consultazione pubblica in sola lettura: download, modifiche, Schede di Sintesi Premium e Area Studio sono disabilitati. Passa al Piano Pro per sbloccare tutte le {scientificSources.length} fonti.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsUpgradeModalOpen(true)}
              style={{
                minHeight: '44px',
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#38bdf8',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Sblocca tutte le {scientificSources.length} fonti
            </button>
          </section>
        }
      >
        <section
          role="region"
          aria-label="Stato archivio completo Piano Pro+"
          style={{
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.28)',
            borderRadius: '0.75rem',
            padding: '0.85rem 1.15rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.82rem', color: '#34d399', fontWeight: 700, flex: '1 1 260px' }}>
            Archivio completo sbloccato: tutte le {scientificSources.length} fonti peer-reviewed con metadati CEBM, PMID e sintesi applicative attive.
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <div role="tablist" aria-label="Modalità consultazione fonti" style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveWorkspaceMode === 'archive'}
                onClick={() => setWorkspaceMode('archive')}
                style={{
                  minHeight: '44px',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '0.5rem',
                  border:
                    effectiveWorkspaceMode === 'archive'
                      ? '1px solid rgba(56, 189, 248, 0.65)'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    effectiveWorkspaceMode === 'archive'
                      ? 'rgba(56, 189, 248, 0.18)'
                      : 'rgba(15, 23, 42, 0.7)',
                  color: effectiveWorkspaceMode === 'archive' ? '#e0f2fe' : '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Archivio fonti
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveWorkspaceMode === 'bulletin'}
                onClick={() => setWorkspaceMode('bulletin')}
                style={{
                  minHeight: '44px',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '0.5rem',
                  border:
                    effectiveWorkspaceMode === 'bulletin'
                      ? '1px solid rgba(99, 102, 241, 0.65)'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    effectiveWorkspaceMode === 'bulletin'
                      ? 'rgba(99, 102, 241, 0.22)'
                      : 'rgba(15, 23, 42, 0.7)',
                  color: effectiveWorkspaceMode === 'bulletin' ? '#e0e7ff' : '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {isTier3 ? 'Bollettino settimanale' : 'Bollettino (Club)'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveWorkspaceMode === 'study_area'}
                onClick={() => setWorkspaceMode('study_area')}
                style={{
                  minHeight: '44px',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '0.5rem',
                  border:
                    effectiveWorkspaceMode === 'study_area'
                      ? '1px solid rgba(56, 189, 248, 0.65)'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    effectiveWorkspaceMode === 'study_area'
                      ? 'rgba(56, 189, 248, 0.18)'
                      : 'rgba(15, 23, 42, 0.7)',
                  color: effectiveWorkspaceMode === 'study_area' ? '#e0f2fe' : '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Area studio offline
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsCommissionModalOpen(true)}
              style={{
                minHeight: '44px',
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(99, 102, 241, 0.5)',
                background: 'rgba(99, 102, 241, 0.18)',
                color: '#c7d2fe',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Proponi alla Commissione
            </button>
          </div>
        </section>
      </FeatureGate>

      {effectiveWorkspaceMode === 'study_area' && !isTier1 ? (
        <StudyAreaDigitalDesk
          activeSource={activeStudySource}
          onUpgradeClick={() => setIsUpgradeModalOpen(true)}
          onBackToArchive={() => setWorkspaceMode('archive')}
        />
      ) : effectiveWorkspaceMode === 'bulletin' && !isTier1 ? (
        <WeeklyScientificBulletin
          onSelectSource={setSelectedSource}
          onUpgradeClick={() => setIsUpgradeModalOpen(true)}
        />
      ) : (
        <>

      {/* Avviso discreto se un deep-link ?paper= punta a uno studio non disponibile */}
      {missingPaperNotice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            background: 'rgba(240, 180, 41, 0.12)',
            border: '1px solid rgba(240, 180, 41, 0.38)',
            borderRadius: '0.6rem',
            padding: '0.75rem 1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            color: '#F0B429',
            fontSize: '0.84rem',
          }}
        >
          <span>{missingPaperNotice}</span>
          <button
            type="button"
            onClick={() => setMissingPaperNotice(null)}
            aria-label="Chiudi avviso pubblicazione"
            style={{
              minHeight: '44px',
              minWidth: '44px',
              padding: '0.4rem 0.85rem',
              borderRadius: '0.375rem',
              border: '1px solid rgba(240, 180, 41, 0.45)',
              background: 'transparent',
              color: '#F0B429',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>
        </div>
      )}

      {/* Toolbar Ricerca & Filtri Avanzati Multi-Criterio */}
      <SourcesFilterBar
        filterState={filterState}
        options={filterOptions}
        totalCount={tierScopedSources.length}
        filteredCount={filteredSources.length}
        onChange={handleFilterChange}
        onReset={handleResetFilters}
      />

      {/* Griglia Card Studi + Paginazione orchestrati da ViewStateContainer */}
      <ViewStateContainer
        state={viewState}
        populatedAriaLabel="Griglia pubblicazioni scientifiche"
        emptyProps={{
          title: 'Nessuna evidenza scientifica trovata',
          description:
            'Nessuna pubblicazione scientifica corrisponde ai filtri o alla ricerca testuale impostata.',
          actionLabel: 'Reimposta Filtri',
          onAction: handleResetFilters,
        }}
      >
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))',
            gap: '1.25rem',
          }}
        >
          {paginatedSources.map((source) => (
            <article
              key={source.id}
              tabIndex={0}
              role="button"
              aria-label={`Apri pubblicazione: ${source.title}`}
              onClick={() => setSelectedSource(source)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedSource(source);
                }
              }}
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                borderRadius: '0.5rem',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem',
                cursor: 'pointer',
                transition: 'border-color 0.2s ease, transform 0.2s ease',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.5rem',
                    gap: '0.4rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.5rem',
                      borderRadius: '0.25rem',
                      background: 'rgba(99, 102, 241, 0.15)',
                      color: '#818cf8',
                    }}
                  >
                    {source.area || 'Generale'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {source.isOpenAccess && (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.45rem',
                          borderRadius: '0.25rem',
                          background: 'rgba(16, 185, 129, 0.15)',
                          color: '#34d399',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                        }}
                      >
                        Open Access
                      </span>
                    )}
                    {!isTier1 && isTier3 ? (
                      <CebmQualityBadges
                        cebmLevel={source.cebmLevel}
                        jcrQuartile={source.jcrQuartile}
                        compact
                      />
                    ) : !isTier1 && source.cebmLevel ? (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.45rem',
                          borderRadius: '0.25rem',
                          background: 'rgba(56, 189, 248, 0.14)',
                          color: '#38bdf8',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                        }}
                      >
                        CEBM {source.cebmLevel}
                      </span>
                    ) : null}
                    <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                      {source.year}
                    </span>
                  </div>
                </div>

                <h3
                  style={{
                    fontSize: '1rem',
                    fontWeight: 700,
                    color: '#f8fafc',
                    margin: '0 0 0.35rem 0',
                    lineHeight: '1.35',
                  }}
                >
                  {source.title}
                </h3>

                <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0 0 0.4rem 0' }}>
                  {source.authors}
                </p>

                <div style={{ fontSize: '0.75rem', color: '#38bdf8', fontStyle: 'italic', marginBottom: '0.5rem' }}>
                  {source.journal}
                </div>

                {source.trainingCategory && (
                  <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#a5b4fc', marginBottom: '0.35rem' }}>
                    {source.trainingCategory}
                  </div>
                )}

                {source.abstract && (
                  <p
                    style={{
                      fontSize: '0.8rem',
                      color: '#94a3b8',
                      margin: 0,
                      lineHeight: '1.45',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {source.abstract}
                  </p>
                )}

                {source.muscleTargets && source.muscleTargets.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.55rem' }}>
                    {source.muscleTargets.slice(0, MAX_CARD_MUSCLE_CHIPS).map((target) => (
                      <span
                        key={target}
                        style={{
                          fontSize: '0.68rem',
                          padding: '0.12rem 0.45rem',
                          borderRadius: '999px',
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.08)',
                          color: '#cbd5e1',
                        }}
                      >
                        {target}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border, #1f293d)',
                  paddingTop: '0.65rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                  {!isTier1 && source.pmid ? `PMID: ${source.pmid}` : source.journal}
                </span>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: '#6366f1',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <span>Leggi evidenza</span>
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </span>
              </div>
            </article>
          ))}
        </section>

        {/* Paginazione */}
        {totalPages > 1 && (
          <nav
            aria-label="Paginazione fonti scientifiche"
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '0.5rem',
              marginTop: '0.5rem',
            }}
          >
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                color: safePage <= 1 ? '#475569' : 'var(--text-primary, #f1f5f9)',
                minHeight: '44px',
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
              }}
            >
              Precedente
            </button>

            <span aria-live="polite" style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #94a3b8)', padding: '0 0.5rem' }}>
              Pagina <strong style={{ color: 'var(--text-primary, #f1f5f9)' }}>{safePage}</strong> di {totalPages}
            </span>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(safePage + 1)}
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                color: safePage >= totalPages ? '#475569' : 'var(--text-primary, #f1f5f9)',
                minHeight: '44px',
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
              }}
            >
              Successiva
            </button>
          </nav>
        )}
      </ViewStateContainer>
        </>
      )}

      {/* Modale Dettaglio Paper */}
      <PaperDetailModal
        paper={selectedSource}
        isOpen={selectedSource !== null}
        isTier1={isTier1}
        isTier3={isTier3}
        onClose={handleClosePaperModal}
        onOpenInStudyArea={isTier1 ? undefined : handleOpenInStudyArea}
      />

      {/* Modale Commissione Scientifica T7 (solo Piano Pro / Club, montata all'apertura) */}
      {!isTier1 && isCommissionModalOpen && (
        <ScientificCommissionSubmissionModal
          isOpen={isCommissionModalOpen}
          onClose={() => setIsCommissionModalOpen(false)}
        />
      )}

      {/* Modale Upgrade per Tier 1 */}
      <TierUpgradeModal
        isOpen={isUpgradeModalOpen}
        targetModule={SOURCES_PRO_UPGRADE_TARGET}
        onClose={() => setIsUpgradeModalOpen(false)}
      />
    </div>
  );
};
