/**
 * src/features/favorites/ProFavoritesView.tsx
 * Vista Preferiti professionali per Piano Pro (cartelle tematiche a singolo livello,
 * tag personalizzati, modelli di programma riutilizzabili con clonazione 1:1, fonti
 * scientifiche e riferimenti ad appunti locali con fallback automatico cloud).
 *
 * Vincoli:
 * - Nessun salvataggio di asset Data Analisi (isolamento DB trasparente).
 * - Condivisione limitata al singolo cliente (nessun broadcast multi-atleta).
 * - Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE), Regola 11.
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { getAllExercises } from '../../data/exercises';
import { scientificSources } from '../../data/sources';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useFavorites } from '../../hooks/useFavorites';
import { useTier } from '../../hooks/useTier';
import { ExerciseCard } from '../catalog/ExerciseCard';
import {
  ExerciseBiomechanicsModal,
  assessExerciseRtpCaution,
} from '../catalog/ExerciseBiomechanicsModal';
import { PREBUILT_PROGRAMS } from '../programming/prebuilt';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import type { FavoriteItemType, StudyNoteRecord } from '../../services/storage/types';
import {
  proFavoritesClient,
  type ProFavoriteFolder,
  type ProFavoritePointer,
  type ProFavoritesClient,
} from '../../services/api/pro-favorites-client';
import type { Exercise } from '../../types/exercise';
import { SILO1_PRO } from '../../types/tier';
import { ThematicFolderManager } from './ThematicFolderManager';
import { CustomTagFilter } from './CustomTagFilter';

type ProKindFilter = 'all' | 'exercises' | 'templates' | 'sources';

const MIN_TOUCH_TARGET_PX = 44;
const PROGRAMMING_HASH = '#programmazione';

const ITEM_TYPE_LABELS: Readonly<Record<FavoriteItemType, string>> = Object.freeze({
  exercise: 'Esercizio 3D',
  custom_video: 'Video 1080p',
  program: 'Scheda base',
  program_template: 'Modello programma',
  source: 'Fonte scientifica',
  local_study_note: 'Appunti locali',
});

export interface ProFavoritesViewProps {
  /** Client opzionale iniettabile per test isolati. */
  readonly client?: ProFavoritesClient;
  /** Callback opzionale per modale upgrade verso Piano Club. */
  readonly onUpgradeClick?: () => void;
}

/**
 * Workspace Preferiti Pro con cartelle tematiche a singolo livello, tag personalizzati,
 * clonazione 1:1 di modelli di programma e fallback cross-device per appunti locali.
 */
export const ProFavoritesView: React.FC<ProFavoritesViewProps> = ({
  client = proFavoritesClient,
  onUpgradeClick,
}) => {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { tier, dataSilo, isTier1 } = useTier();
  const {
    isFavorite,
    toggleFavorite,
    favoritesCount,
    getFavoriteExercises,
  } = useFavorites();

  const userId = selectedAthlete?.id ?? 'default';
  const effectiveSilo = tier === 'tier2' ? SILO1_PRO : dataSilo;

  const [folders, setFolders] = useState<readonly ProFavoriteFolder[]>([]);
  const [availableTags, setAvailableTags] = useState<readonly string[]>([]);
  const [pointers, setPointers] = useState<readonly ProFavoritePointer[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedFolderId, setSelectedFolderId] = useState<string | null | 'unfiled'>(null);
  const [selectedTags, setSelectedTags] = useState<readonly string[]>([]);
  const [kindFilter, setKindFilter] = useState<ProKindFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [modalExercise, setModalExercise] = useState<Exercise | null>(null);

  // Modulo rapido aggiunta puntatore Pro
  const [quickKind, setQuickKind] = useState<'program_template' | 'source' | 'local_study_note'>('program_template');
  const [quickItemId, setQuickItemId] = useState<string>(PREBUILT_PROGRAMS[0]?.id ?? '');
  const [quickFolderId, setQuickFolderId] = useState<string>('');
  const [quickTagsInput, setQuickTagsInput] = useState<string>('');
  const [localStudyNotes, setLocalStudyNotes] = useState<readonly StudyNoteRecord[]>([]);

  const catalogExercises = useMemo<Exercise[]>(() => getAllExercises(), []);
  const allFavExercises = useMemo<Exercise[]>(
    () => getFavoriteExercises(catalogExercises),
    [getFavoriteExercises, catalogExercises]
  );

  const loadWorkspace = useCallback(async (): Promise<void> => {
    if (isTier1) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [wsRes, notes] = await Promise.all([
        client.getWorkspace({
          tier,
          siloPartition: effectiveSilo,
          userId,
        }),
        athleteScopedStorage.getStudyNotes({ athleteId: userId, siloPartition: effectiveSilo }),
      ]);
      setFolders(wsRes.data.folders);
      setAvailableTags(wsRes.data.tags);
      setPointers(wsRes.data.pointers);
      setLocalStudyNotes(notes);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Impossibile caricare i preferiti professionali.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [client, effectiveSilo, isTier1, tier, userId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const pointerCountsByFolder = useMemo<Record<string, number>>(() => {
    const counts: Record<string, number> = { unfiled: 0 };
    for (const ptr of pointers) {
      if (ptr.folderId) {
        counts[ptr.folderId] = (counts[ptr.folderId] ?? 0) + 1;
      } else {
        counts.unfiled = (counts.unfiled ?? 0) + 1;
      }
    }
    return counts;
  }, [pointers]);

  const filteredPointers = useMemo<ProFavoritePointer[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return pointers.filter((ptr) => {
      if (selectedFolderId === 'unfiled' && ptr.folderId) return false;
      if (selectedFolderId && selectedFolderId !== 'unfiled' && ptr.folderId !== selectedFolderId) {
        return false;
      }
      if (selectedTags.length > 0) {
        const set = new Set(ptr.tags);
        if (!selectedTags.every((t) => set.has(t))) return false;
      }
      if (kindFilter === 'exercises' && ptr.itemType !== 'exercise' && ptr.itemType !== 'custom_video') {
        return false;
      }
      if (kindFilter === 'templates' && ptr.itemType !== 'program_template' && ptr.itemType !== 'program') {
        return false;
      }
      if (kindFilter === 'sources' && ptr.itemType !== 'source' && ptr.itemType !== 'local_study_note') {
        return false;
      }
      if (q) {
        const matchTitle = ptr.title.toLowerCase().includes(q);
        const matchSub = (ptr.subtitle ?? '').toLowerCase().includes(q);
        const matchTag = ptr.tags.some((t) => t.includes(q));
        if (!matchTitle && !matchSub && !matchTag) return false;
      }
      return true;
    });
  }, [kindFilter, pointers, searchQuery, selectedFolderId, selectedTags]);

  const handleCreateFolder = useCallback(
    async (name: string): Promise<void> => {
      await client.createFolder({
        tier,
        siloPartition: effectiveSilo,
        userId,
        name,
      });
      setStatusMessage(`Cartella "${name}" creata con successo.`);
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, tier, userId]
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string): Promise<void> => {
      await client.deleteFolder({
        tier,
        siloPartition: effectiveSilo,
        userId,
        folderId,
      });
      if (selectedFolderId === folderId) {
        setSelectedFolderId(null);
      }
      setStatusMessage('Cartella rimossa: i contenuti sono stati spostati in Senza cartella.');
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, selectedFolderId, tier, userId]
  );

  const handleToggleTag = useCallback((tag: string): void => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  }, []);

  const handleQuickSave = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      if (!quickItemId) return;
      setErrorMessage(null);
      setStatusMessage(null);

      const rawTags = quickTagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      let title = quickItemId;
      let subtitle: string | undefined;
      let sourcePaperId: string | undefined;
      let localStudyNoteId: string | undefined;

      if (quickKind === 'program_template') {
        const match = PREBUILT_PROGRAMS.find((p) => p.id === quickItemId);
        if (match) {
          title = match.title;
          subtitle = `${match.category} · ${match.frequencyPerWeek} volte/settimana`;
        }
      } else if (quickKind === 'source') {
        const match = scientificSources.find((s) => s.id === quickItemId);
        if (match) {
          title = match.title;
          subtitle = `${match.journal} (${match.year})`;
          sourcePaperId = match.id;
        }
      } else if (quickKind === 'local_study_note') {
        const match = localStudyNotes.find((n) => n.noteId === quickItemId);
        if (match) {
          title = match.title;
          subtitle = match.sourceTitle ?? 'Appunto personale salvato sul dispositivo';
          sourcePaperId = match.sourceId;
          localStudyNoteId = match.noteId;
        }
      }

      try {
        await client.savePointer({
          tier,
          siloPartition: effectiveSilo,
          userId,
          itemType: quickKind,
          itemId: quickItemId,
          title,
          subtitle,
          folderId: quickFolderId || null,
          tags: rawTags,
          sourcePaperId,
          localStudyNoteId,
        });
        setQuickTagsInput('');
        setStatusMessage(`"${title}" salvato nei Preferiti Pro.`);
        await loadWorkspace();
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Impossibile salvare il puntatore.'
        );
      }
    },
    [
      client,
      effectiveSilo,
      loadWorkspace,
      localStudyNotes,
      quickFolderId,
      quickItemId,
      quickKind,
      quickTagsInput,
      tier,
      userId,
    ]
  );

  const handleCloneTemplate = useCallback(
    async (pointer: ProFavoritePointer): Promise<void> => {
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const receipt = await client.cloneTemplateForClient({
          tier,
          siloPartition: effectiveSilo,
          userId,
          bookmarkId: pointer.bookmarkId,
          targetClientIds: [userId],
        });
        setStatusMessage(receipt.data.message);
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Impossibile clonare il modello.'
        );
      }
    },
    [client, effectiveSilo, tier, userId]
  );

  const handleOpenStudyNote = useCallback(
    async (pointer: ProFavoritePointer): Promise<void> => {
      const resolution = await client.resolveLocalStudyNote(
        { athleteId: userId, siloPartition: effectiveSilo },
        pointer
      );
      if (resolution.availableLocally) {
        setStatusMessage(`Appunto locale "${pointer.title}" pronto per la consultazione nell'Area Studio.`);
      } else {
        setStatusMessage(
          resolution.fallbackMessage ??
            'Appunto non presente su questo dispositivo: apri la scheda di sintesi cloud.'
        );
      }
      if (typeof window !== 'undefined') {
        window.location.hash = resolution.fallbackHash;
      }
    },
    [client, effectiveSilo, userId]
  );

  const handleMovePointerFolder = useCallback(
    async (bookmarkId: string, nextFolderId: string): Promise<void> => {
      await client.updatePointerOrganization({
        tier,
        siloPartition: effectiveSilo,
        userId,
        bookmarkId,
        folderId: nextFolderId || null,
      });
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, tier, userId]
  );

  const handleDeletePointer = useCallback(
    async (bookmarkId: string): Promise<void> => {
      await client.deletePointer({
        tier,
        siloPartition: effectiveSilo,
        userId,
        bookmarkId,
      });
      setStatusMessage('Elemento rimosso dai Preferiti Pro.');
      await loadWorkspace();
    },
    [client, effectiveSilo, loadWorkspace, tier, userId]
  );

  const cautionsByExerciseId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof assessExerciseRtpCaution>>();
    for (const ex of allFavExercises) {
      const result = assessExerciseRtpCaution(ex, selectedAthlete);
      if (result.flagged) {
        map.set(ex.id, result);
      }
    }
    return map;
  }, [allFavExercises, selectedAthlete]);

  const showQuickCatalogOptions =
    quickKind === 'program_template'
      ? PREBUILT_PROGRAMS.map((p) => ({ id: p.id, label: p.title }))
      : quickKind === 'source'
        ? scientificSources.slice(0, 40).map((s) => ({ id: s.id, label: `${s.title} (${s.year})` }))
        : localStudyNotes.map((n) => ({ id: n.noteId, label: n.title }));

  const viewState = isLoading
    ? 'loading'
    : filteredPointers.length === 0 && (kindFilter !== 'all' || selectedFolderId !== null || selectedTags.length > 0 || allFavExercises.length === 0)
      ? 'empty'
      : 'populated';

  return (
    <FeatureGate
      requiredTier="tier2"
      title="Preferiti Pro: cartelle, tag e modelli"
      description="Organizza esercizi, video 1080p, modelli di programma riutilizzabili e fonti scientifiche in cartelle tematiche e tag."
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
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: '#f87171',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                }}
              >
                LA TUA LIBRERIA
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
                <strong style={{ color: '#f87171' }}>{pointers.length + favoritesCount}</strong> elementi salvati
              </span>
              {athleteFullName && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: '#38bdf8',
                    background: 'rgba(56, 189, 248, 0.1)',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '999px',
                    fontWeight: 600,
                  }}
                >
                  Atleta: {athleteFullName}
                </span>
              )}
            </div>
            <h2 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#f1f5f9' }}>
              Preferiti
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#94a3b8' }}>
              Archivio professionale personale con cartelle tematiche a singolo livello, tag personalizzati, modelli di programma riutilizzabili e fonti scientifiche.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') window.location.hash = PROGRAMMING_HASH;
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(94, 106, 210, 0.65)',
              background: '#5E6AD2',
              color: '#F3F5F7',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Vai a Programmazione
          </button>
        </section>

        {/* Informativa isolamento Data Analisi */}
        <div
          role="note"
          style={{
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            borderRadius: '0.65rem',
            padding: '0.75rem 1rem',
            fontSize: '0.8rem',
            color: '#cbd5e1',
          }}
        >
          I report e i video della sezione Data Analisi restano isolati nel proprio archivio dedicato e non possono essere salvati nei Preferiti del Piano Pro. La condivisione modelli avviene solo verso un singolo cliente alla volta.
        </div>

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

        {/* Gestore Cartelle Tematiche a singolo livello */}
        <ThematicFolderManager
          folders={folders}
          selectedFolderId={selectedFolderId}
          pointerCountsByFolder={pointerCountsByFolder}
          totalPointersCount={pointers.length}
          onSelectFolder={setSelectedFolderId}
          onCreateFolder={handleCreateFolder}
          onDeleteFolder={handleDeleteFolder}
        />

        {/* Barra filtri per Tag personalizzati */}
        <CustomTagFilter
          availableTags={availableTags}
          selectedTags={selectedTags}
          onToggleTag={handleToggleTag}
          onClearTags={() => setSelectedTags([])}
        />

        {/* Aggiunta rapida modello programma, fonte o appunto locale */}
        <form
          onSubmit={(e) => {
            void handleQuickSave(e);
          }}
          aria-label="Aggiungi ai Preferiti Pro"
          style={{
            background: '#0f172a',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '0.9rem 1rem',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.6rem',
            alignItems: 'flex-end',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#94a3b8' }}>
            <span>Tipologia</span>
            <select
              value={quickKind}
              onChange={(e) => {
                const nextKind = e.target.value as 'program_template' | 'source' | 'local_study_note';
                setQuickKind(nextKind);
                if (nextKind === 'program_template') setQuickItemId(PREBUILT_PROGRAMS[0]?.id ?? '');
                else if (nextKind === 'source') setQuickItemId(scientificSources[0]?.id ?? '');
                else setQuickItemId(localStudyNotes[0]?.noteId ?? '');
              }}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.65rem', fontSize: '0.82rem' }}
            >
              <option value="program_template">Modello programma</option>
              <option value="source">Fonte scientifica</option>
              <option value="local_study_note">Appunto locale</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#94a3b8', flex: '1 1 210px' }}>
            <span>Elemento da salvare</span>
            <select
              value={quickItemId}
              onChange={(e) => setQuickItemId(e.target.value)}
              disabled={showQuickCatalogOptions.length === 0}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.65rem', fontSize: '0.82rem' }}
            >
              {showQuickCatalogOptions.length === 0 ? (
                <option value="">Nessun appunto locale presente</option>
              ) : (
                showQuickCatalogOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))
              )}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#94a3b8' }}>
            <span>Cartella</span>
            <select
              value={quickFolderId}
              onChange={(e) => setQuickFolderId(e.target.value)}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.65rem', fontSize: '0.82rem' }}
            >
              <option value="">Senza cartella</option>
              {folders.map((f) => (
                <option key={f.folderId} value={f.folderId}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#94a3b8', flex: '1 1 160px' }}>
            <span>Tag (separati da virgola)</span>
            <input
              type="text"
              value={quickTagsInput}
              onChange={(e) => setQuickTagsInput(e.target.value)}
              placeholder="ipertrofia, forza"
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.7rem', fontSize: '0.82rem', boxSizing: 'border-box' }}
            />
          </label>

          <button
            type="submit"
            disabled={!quickItemId}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 1rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(16, 185, 129, 0.5)',
              background: 'rgba(16, 185, 129, 0.16)',
              color: '#6ee7b7',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: quickItemId ? 'pointer' : 'not-allowed',
              boxSizing: 'border-box',
            }}
          >
            Salva nei Preferiti
          </button>
        </form>

        {/* Ricerca e filtro tipologia */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cerca per titolo, descrizione o tag..."
            aria-label="Cerca tra i preferiti Pro"
            style={{
              flex: '1 1 220px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              background: '#111827',
              border: '1px solid #334155',
              color: '#f1f5f9',
              borderRadius: '0.5rem',
              padding: '0 0.85rem',
              fontSize: '0.84rem',
              boxSizing: 'border-box',
            }}
          />
          {(
            [
              { id: 'all', label: 'Tutti' },
              { id: 'exercises', label: 'Esercizi e Video' },
              { id: 'templates', label: 'Modelli programma' },
              { id: 'sources', label: 'Fonti e Appunti' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={kindFilter === tab.id}
              onClick={() => setKindFilter(tab.id)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.4rem 0.85rem',
                borderRadius: '999px',
                border:
                  kindFilter === tab.id
                    ? '1px solid rgba(99, 102, 241, 0.65)'
                    : '1px solid rgba(148, 163, 184, 0.3)',
                background:
                  kindFilter === tab.id
                    ? 'rgba(99, 102, 241, 0.2)'
                    : 'rgba(15, 23, 42, 0.65)',
                color: kindFilter === tab.id ? '#e0e7ff' : '#cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Lista Puntatori Pro & Esercizi Preferiti */}
        <ViewStateContainer
          state={viewState}
          populatedAriaLabel="Archivio Preferiti Pro"
          loadingProps={{ label: 'Caricamento cartelle e tag...' }}
          emptyProps={{
            title: 'Nessun preferito in questa vista',
            description:
              'Aggiungi un modello di programma, una fonte scientifica o un esercizio ai preferiti per organizzarli nelle tue cartelle tematiche.',
            actionLabel: 'Mostra tutti',
            onAction: () => {
              setSelectedFolderId(null);
              setSelectedTags([]);
              setKindFilter('all');
              setSearchQuery('');
            },
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {filteredPointers.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))',
                  gap: '1rem',
                }}
              >
                {filteredPointers.map((ptr) => (
                  <article
                    key={ptr.bookmarkId}
                    style={{
                      background: '#111827',
                      border: '1px solid #1f293d',
                      borderRadius: '0.65rem',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#818cf8' }}>
                          {ITEM_TYPE_LABELS[ptr.itemType]}
                        </span>
                        <select
                          aria-label={`Sposta "${ptr.title}" in cartella`}
                          value={ptr.folderId ?? ''}
                          onChange={(e) => {
                            void handleMovePointerFolder(ptr.bookmarkId, e.target.value);
                          }}
                          style={{
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            background: '#080c16',
                            border: '1px solid #334155',
                            color: '#cbd5e1',
                            borderRadius: '0.4rem',
                            padding: '0 0.5rem',
                            fontSize: '0.74rem',
                          }}
                        >
                          <option value="">Senza cartella</option>
                          {folders.map((f) => (
                            <option key={f.folderId} value={f.folderId}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#f8fafc' }}>
                        {ptr.title}
                      </h4>
                      {ptr.subtitle && (
                        <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{ptr.subtitle}</span>
                      )}
                      {ptr.tags.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                          {ptr.tags.map((t) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '0.7rem',
                                padding: '0.12rem 0.45rem',
                                borderRadius: '999px',
                                background: 'rgba(16, 185, 129, 0.14)',
                                color: '#6ee7b7',
                              }}
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', borderTop: '1px solid #1f293d', paddingTop: '0.65rem' }}>
                      {ptr.itemType === 'program_template' && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleCloneTemplate(ptr);
                          }}
                          style={{
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.4rem 0.85rem',
                            borderRadius: '0.45rem',
                            border: '1px solid rgba(56, 189, 248, 0.5)',
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#38bdf8',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            boxSizing: 'border-box',
                          }}
                        >
                          Clona per cliente (1:1)
                        </button>
                      )}

                      {ptr.itemType === 'local_study_note' && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleOpenStudyNote(ptr);
                          }}
                          style={{
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.4rem 0.85rem',
                            borderRadius: '0.45rem',
                            border: '1px solid rgba(99, 102, 241, 0.5)',
                            background: 'rgba(99, 102, 241, 0.14)',
                            color: '#c7d2fe',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            boxSizing: 'border-box',
                          }}
                        >
                          Apri appunti
                        </button>
                      )}

                      {ptr.itemType === 'source' && ptr.sourcePaperId && (
                        <a
                          href={`#fonti?paper=${encodeURIComponent(ptr.sourcePaperId)}`}
                          style={{
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.4rem 0.85rem',
                            borderRadius: '0.45rem',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: 'rgba(56, 189, 248, 0.12)',
                            color: '#38bdf8',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            boxSizing: 'border-box',
                          }}
                        >
                          Apri fonte
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          void handleDeletePointer(ptr.bookmarkId);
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
                    </div>
                  </article>
                ))}
              </div>
            )}

            {allFavExercises.length > 0 && (kindFilter === 'all' || kindFilter === 'exercises') && (
              <section aria-label="Esercizi e video 1080p salvati" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#f1f5f9' }}>
                  Esercizi 3D e video personali salvati ({allFavExercises.length})
                </h3>
                <div className="catalog-grid favorites-grid">
                  {allFavExercises.map((exercise) => (
                    <ExerciseCard
                      key={exercise.id}
                      exercise={exercise}
                      isFavorite={isFavorite(exercise.id)}
                      onToggleFavorite={toggleFavorite}
                      onOpenDetailModal={setModalExercise}
                      caution={cautionsByExerciseId.get(exercise.id)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        </ViewStateContainer>

        <ExerciseBiomechanicsModal
          exercise={modalExercise}
          isOpen={modalExercise !== null}
          onClose={() => setModalExercise(null)}
          isFavorite={modalExercise ? isFavorite(modalExercise.id) : false}
          onToggleFavorite={toggleFavorite}
          caution={modalExercise ? cautionsByExerciseId.get(modalExercise.id) : undefined}
        />
      </div>
    </FeatureGate>
  );
};
