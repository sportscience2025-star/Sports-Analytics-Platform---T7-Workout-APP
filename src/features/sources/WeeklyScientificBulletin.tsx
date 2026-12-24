/**
 * src/features/sources/WeeklyScientificBulletin.tsx
 * Bollettino Settimanale Accademico personalizzato per le discipline del club (Piano Club).
 * Integra i badge CEBM/JCR certificati e la sincronizzazione 1-Click verso il RAG del team.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 11: Italiano corretto con accenti, nessun ID tecnico o termine interno esposto.
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { useTier } from '../../hooks/useTier';
import {
  BULLETIN_DISCIPLINE_OPTIONS,
  eliteSourcesClient,
  type EliteSourcesClient,
  type WeeklyBulletinResponse,
} from '../../services/api/elite-sources-client';
import { CebmQualityBadges } from './CebmQualityBadges';
import { OneClickRagSyncButton } from './OneClickRagSyncButton';

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_TENANT_ID = 'active_club';
const DEFAULT_BULLETIN_LIMIT = 12;

export interface WeeklyScientificBulletinProps {
  /** Callback per aprire il dettaglio completo di uno studio selezionato dal bollettino. */
  readonly onSelectSource: (source: ScientificSourceRecord) => void;
  /** Callback opzionale per richiedere l'upgrade dal fallback del Piano Base/Pro. */
  readonly onUpgradeClick?: () => void;
  /** Client opzionale iniettabile per collaudi unitari. */
  readonly client?: EliteSourcesClient;
}

/**
 * Renderizza il feed del Bollettino Settimanale Accademico filtrabile per disciplina sportiva.
 *
 * @param props - Handler apertura studio, upgrade e client opzionale
 * @returns Vista protetta da `FeatureGate` per il Piano Club
 */
export const WeeklyScientificBulletin: React.FC<WeeklyScientificBulletinProps> = ({
  onSelectSource,
  onUpgradeClick,
  client = eliteSourcesClient,
}) => {
  const { tier, dataSilo, isTier3 } = useTier();
  const [disciplineId, setDisciplineId] = useState<string>('all');
  const [bulletin, setBulletin] = useState<WeeklyBulletinResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadBulletin = useCallback(
    async (selectedDiscipline: string): Promise<void> => {
      if (!isTier3) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const response = await client.getWeeklyBulletin({
          tier,
          siloPartition: dataSilo,
          clubId: DEFAULT_CLUB_TENANT_ID,
          disciplineId: selectedDiscipline,
          limit: DEFAULT_BULLETIN_LIMIT,
        });
        setBulletin(response.data);
      } catch (error: unknown) {
        const message =
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : 'Impossibile caricare il bollettino settimanale.';
        setErrorMessage(message);
      } finally {
        setIsLoading(false);
      }
    },
    [client, dataSilo, isTier3, tier]
  );

  useEffect(() => {
    void loadBulletin(disciplineId);
  }, [disciplineId, loadBulletin]);

  const viewState = isLoading
    ? 'loading'
    : errorMessage
      ? 'error'
      : !bulletin || bulletin.items.length === 0
        ? 'empty'
        : 'populated';

  return (
    <FeatureGate
      requiredTier="tier3"
      title="Bollettino settimanale accademico"
      description="Ricevi ogni settimana la selezione delle pubblicazioni più rilevanti filtrate per gli sport praticati dal club."
      onUpgradeClick={onUpgradeClick}
      fallback={
        <section
          role="region"
          aria-label="Bollettino settimanale riservato al Piano Club"
          style={{
            background: 'rgba(99, 102, 241, 0.08)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '0.75rem',
            padding: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.85rem',
          }}
        >
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <strong style={{ fontSize: '0.92rem', color: '#c7d2fe' }}>
              Bollettino settimanale accademico (Piano Club)
            </strong>
            <span style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
              La rassegna scientifica personalizzata per disciplina, gli indicatori JCR certificati e la sincronizzazione 1-Click verso il RAG del team sono inclusi nel Piano Club.
            </span>
          </div>
          {onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(99, 102, 241, 0.5)',
                background: 'rgba(99, 102, 241, 0.2)',
                color: '#e0e7ff',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Attiva Piano Club
            </button>
          )}
        </section>
      }
    >
      <section
        aria-label="Bollettino settimanale accademico"
        style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
      >
        <div
          style={{
            background: 'var(--bg-surface, #111827)',
            border: '1px solid var(--border, #1f293d)',
            borderRadius: '0.75rem',
            padding: '1rem 1.2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700, color: '#f8fafc' }}>
                Bollettino settimanale accademico
              </h3>
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                Selezione ragionata delle evidenze scientifiche più rilevanti per le discipline sportive del club.
              </p>
            </div>
            {bulletin && (
              <span
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: '#38bdf8',
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: '999px',
                  padding: '0.25rem 0.7rem',
                }}
              >
                {bulletin.weekLabel}
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="Filtra bollettino per disciplina"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}
          >
            {BULLETIN_DISCIPLINE_OPTIONS.map((option) => {
              const isSelected = disciplineId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setDisciplineId(option.id)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.85rem',
                    borderRadius: '999px',
                    border: isSelected
                      ? '1px solid rgba(56, 189, 248, 0.65)'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                    background: isSelected
                      ? 'rgba(56, 189, 248, 0.2)'
                      : 'rgba(15, 23, 42, 0.65)',
                    color: isSelected ? '#e0f2fe' : '#cbd5e1',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <ViewStateContainer
          state={viewState}
          populatedAriaLabel="Elenco studi del bollettino settimanale"
          loadingProps={{
            label: 'Caricamento del bollettino settimanale in corso...',
          }}
          emptyProps={{
            title: 'Nessuno studio disponibile per questa disciplina',
            description: 'Prova a selezionare un altro filtro sportivo per visualizzare le novità disponibili.',
            actionLabel: 'Mostra tutti gli sport',
            onAction: () => setDisciplineId('all'),
          }}
          errorProps={{
            title: 'Errore nel caricamento del bollettino',
            message: errorMessage ?? 'Si è verificato un problema imprevisto.',
            onRetry: () => {
              void loadBulletin(disciplineId);
            },
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
              gap: '1.1rem',
            }}
          >
            {bulletin?.items.map((item) => (
              <article
                key={item.source.id}
                style={{
                  background: 'var(--bg-surface, #111827)',
                  border: '1px solid var(--border, #1f293d)',
                  borderRadius: '0.6rem',
                  padding: '1.1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.8rem',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: '#a5b4fc',
                        background: 'rgba(99, 102, 241, 0.14)',
                        borderRadius: '0.25rem',
                        padding: '0.16rem 0.48rem',
                      }}
                    >
                      {item.disciplineMatchLabel}
                    </span>
                    <CebmQualityBadges
                      cebmLevel={item.source.cebmLevel}
                      jcrQuartile={item.source.jcrQuartile}
                      compact
                    />
                  </div>

                  <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#f8fafc', lineHeight: 1.35 }}>
                    {item.source.title}
                  </h4>
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    {item.source.authors} · <span style={{ color: '#38bdf8', fontStyle: 'italic' }}>{item.source.journal}</span> ({item.source.year})
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {item.practiceNote}
                  </p>
                </div>

                <div
                  style={{
                    borderTop: '1px solid var(--border, #1f293d)',
                    paddingTop: '0.7rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSource(item.source)}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.45rem 0.85rem',
                      borderRadius: '0.5rem',
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#f1f5f9',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    Apri studio
                  </button>
                  <OneClickRagSyncButton source={item.source} compact client={client} />
                </div>
              </article>
            ))}
          </div>
        </ViewStateContainer>
      </section>
    </FeatureGate>
  );
};
