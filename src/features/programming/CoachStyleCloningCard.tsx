/**
 * src/features/programming/CoachStyleCloningCard.tsx
 * Configuratore stilistico Coach Style Cloning verso Silo 2 Bunker KMS (`coach_methodology_embeddings`):
 * consente allo staff Tier 3 di definire lessico tecnico, principi metodologici e moduli preferiti
 * sincronizzando via Thin-Client `teamMicrocycleClient.syncCoachStyleCloningToBunker` senza uso di `vector-store.ts` locale.
 *
 * Conforme a ADR-01 (Thin-Client), ADR-02 (Silo 2 Bunker), Regola 01 (strict TS, zero any, zero emoji)
 * e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState, useCallback } from 'react';
import {
  SILO2_CLUB_BUNKER,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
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
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  extractSafeErrorMessage,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  COACH_EMBEDDINGS_COLLECTION,
  teamMicrocycleClient,
  type CoachStyleProfile,
  type SyncCoachStyleCloningInput,
} from '../../services/api/team-microcycle-client';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE COACH STYLE CLONING (REGOLA 02)
// ============================================================================

export const SILO2_KMS_EXPLICIT_BADGE =
  'Silo 2 Bunker KMS (coach_methodology_embeddings) — Zero Vector Store Locale';

const CARD_RADIUS_PX = 16;
const SUCCESS_TEXT_SAFE = '#34D399';
const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
const SILO2_BADGE_BG = 'rgba(56, 189, 248, 0.14)';
const SILO2_BADGE_BORDER = 'rgba(56, 189, 248, 0.42)';
const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
const DEFAULT_COACH_NAME = 'Mister Andrea Conti';
const DEFAULT_LEXICON_RAW = 'Riaggressione 5s, Ampiezza, Transizione Positiva, Densita Centrale';
const DEFAULT_PRINCIPLES_RAW =
  'Microciclo strutturato su intensita specifiche; Protezione Titolari >60 min in MD+1; Compensazione neuromuscolare Riserve';
const DEFAULT_FORMATIONS_RAW = '4-3-3, 3-4-2-1';

export interface CoachStyleCloningCardProps {
  /** Piano Tier corrente letto da `useTier()`. */
  readonly tier: TierLevel;
  /** Partizione dati Silo corrente letta da `useTier()`. */
  readonly siloPartition: DataSiloPartition;
  /** Identificativo club tenant attivo su Silo 2. */
  readonly clubId?: string;
  /** Profilo gia sincronizzato opzionale. */
  readonly initialProfile?: CoachStyleProfile | null;
  /** Funzione di sync iniettabile per test o override; default `teamMicrocycleClient.syncCoachStyleCloningToBunker`. */
  readonly onSyncRequest?: (input: SyncCoachStyleCloningInput) => Promise<CoachStyleProfile>;
  /** Callback notificata al completamento della sincronizzazione verso Silo 2 KMS. */
  readonly onProfileSynced?: (profile: CoachStyleProfile) => void;
}

/**
 * Converte una stringa separata da virgole o a capo in un elenco pulito di tag.
 *
 * @param raw - Testo grezzo separato da `,` o `;` o newline
 * @returns Array di stringhe non vuote e deduplicate
 */
function parseDelimitedList(raw: string): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const trimmed = part.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Card di configurazione e sincronizzazione del profilo stilistico del coach verso
 * Silo 2 Bunker KMS (`coach_methodology_embeddings`), senza alcun uso di `vector-store.ts` locale.
 *
 * @param props - Contesto tier/silo, identificativo club e callback di sincronizzazione
 * @returns Pannello Dark Cockpit per Coach Style Cloning
 */
export const CoachStyleCloningCard: React.FC<CoachStyleCloningCardProps> = ({
  tier,
  siloPartition,
  clubId = DEFAULT_CLUB_ID,
  initialProfile = null,
  onSyncRequest,
  onProfileSynced,
}) => {
  const [coachName, setCoachName] = useState<string>(
    initialProfile?.coachName ?? DEFAULT_COACH_NAME
  );
  const [lexiconInput, setLexiconInput] = useState<string>(
    initialProfile ? initialProfile.lexiconTags.join(', ') : DEFAULT_LEXICON_RAW
  );
  const [principlesInput, setPrinciplesInput] = useState<string>(
    initialProfile
      ? initialProfile.methodologyPrinciples.join('; ')
      : DEFAULT_PRINCIPLES_RAW
  );
  const [formationsInput, setFormationsInput] = useState<string>(
    initialProfile
      ? initialProfile.preferredFormations.join(', ')
      : DEFAULT_FORMATIONS_RAW
  );
  const [syncedProfile, setSyncedProfile] = useState<CoachStyleProfile | null>(
    initialProfile
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const handleSyncSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setIsSyncing(true);
      setSyncError(null);

      try {
        const input: SyncCoachStyleCloningInput = {
          tier,
          siloPartition,
          clubId: clubId.trim() || DEFAULT_CLUB_ID,
          coachName,
          lexiconTags: parseDelimitedList(lexiconInput),
          methodologyPrinciples: parseDelimitedList(principlesInput),
          preferredFormations: parseDelimitedList(formationsInput),
        };

        const profile = onSyncRequest
          ? await onSyncRequest(input)
          : await teamMicrocycleClient.syncCoachStyleCloningToBunker(input);

        setSyncedProfile(profile);
        if (typeof onProfileSynced === 'function') {
          onProfileSynced(profile);
        }
      } catch (err) {
        setSyncError(
          extractSafeErrorMessage(
            err,
            'Errore durante la sincronizzazione Coach Style Cloning su Silo 2 KMS.'
          )
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [
      tier,
      siloPartition,
      clubId,
      coachName,
      lexiconInput,
      principlesInput,
      formationsInput,
      onSyncRequest,
      onProfileSynced,
    ]
  );

  const isBunkerSilo = siloPartition === SILO2_CLUB_BUNKER;

  return (
    <section
      aria-label="Coach Style Cloning verso Silo 2 KMS"
      data-coach-cloning-collection={COACH_EMBEDDINGS_COLLECTION}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '1.25rem',
        borderRadius: `${CARD_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione + Badge esplicito Silo 2 Bunker KMS */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: '1.05rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Coach Style Cloning — Lessico & Metodologia
          </h3>

          <span
            data-silo2-kms-badge="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0.28rem 0.7rem',
              borderRadius: '999px',
              backgroundColor: SILO2_BADGE_BG,
              border: `1px solid ${SILO2_BADGE_BORDER}`,
              color: ACCENT_CYAN,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            {SILO2_KMS_EXPLICIT_BADGE}
          </span>
        </div>

        <p
          style={{
            margin: 0,
            fontSize: '0.82rem',
            color: TEXT_SECONDARY_CONTRAST,
            lineHeight: 1.45,
          }}
        >
          Indicizza il lessico tattico e i principi metodologici dello staff esclusivamente nel vault crittografato Silo 2 Club Bunker ({COACH_EMBEDDINGS_COLLECTION}). Nessun embedding viene salvato in locale.
        </p>
      </div>

      {!isBunkerSilo && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.8rem',
            fontWeight: 600,
          }}
        >
          Attenzione: la partizione corrente ({siloPartition}) non e Silo 2 Club Bunker. La sincronizzazione richiede Tier 3 su silo2_club_bunker.
        </div>
      )}

      <form
        onSubmit={handleSyncSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '0.75rem',
          }}
        >
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
              fontSize: '0.78rem',
              fontWeight: 700,
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <span>Nominativo Head Coach / Staff</span>
            <input
              type="text"
              value={coachName}
              onChange={(e) => setCoachName(e.target.value)}
              placeholder="Es. Mister Andrea Conti"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.85rem',
                boxSizing: 'border-box',
              }}
            />
          </label>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
              fontSize: '0.78rem',
              fontWeight: 700,
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <span>Moduli & Sistemi Tattici Preferiti</span>
            <input
              type="text"
              value={formationsInput}
              onChange={(e) => setFormationsInput(e.target.value)}
              placeholder="Es. 4-3-3, 3-5-2"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.85rem',
                boxSizing: 'border-box',
              }}
            />
          </label>
        </div>

        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          <span>Tag Lessico Tecnico del Coach (separati da virgola)</span>
          <input
            type="text"
            value={lexiconInput}
            onChange={(e) => setLexiconInput(e.target.value)}
            placeholder="Es. Riaggressione 5s, Ampiezza, Densita Centrale"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.85rem',
              boxSizing: 'border-box',
            }}
          />
        </label>

        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          <span>Principi Metodologici & Regole Carico (separati da punto e virgola)</span>
          <textarea
            rows={3}
            value={principlesInput}
            onChange={(e) => setPrinciplesInput(e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX * 2}px`,
              padding: '0.6rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              lineHeight: 1.45,
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
        </label>

        {syncError && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            {syncError}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
            Club Tenant: {sanitizeDisplayText(clubId, DEFAULT_CLUB_ID)} | Target: {COACH_EMBEDDINGS_COLLECTION}
          </span>

          <button
            type="submit"
            disabled={isSyncing}
            onFocus={(e) => handleFocus('sync-coach-style-btn', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1.15rem',
              borderRadius: '10px',
              border: `1px solid ${ACCENT_INDIGO}`,
              backgroundColor: isSyncing ? SURFACE_SUBTLE_BG : 'rgba(94, 106, 210, 0.25)',
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: isSyncing ? 'wait' : 'pointer',
              ...getCommonFocusStyle(focusedId === 'sync-coach-style-btn'),
            }}
          >
            {isSyncing
              ? 'Sincronizzazione Silo 2 KMS...'
              : 'Sincronizza Stile Coach su Silo 2 KMS'}
          </button>
        </div>
      </form>

      {syncedProfile && (
        <div
          role="status"
          aria-live="polite"
          data-coach-style-synced="true"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SUCCESS_SURFACE_BG,
            border: `1px solid ${SUCCESS_BORDER_COLOR}`,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.4rem',
            }}
          >
            <span style={{ fontSize: '0.82rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
              Profilo Stile Sincronizzato su Silo 2 Bunker KMS
            </span>
            <span style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>
              localVectorStoreUsed: {String(syncedProfile.localVectorStoreUsed)} | {syncedProfile.embeddingTarget}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {syncedProfile.lexiconTags.map((tag) => (
              <span
                key={tag}
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  color: ACCENT_CYAN,
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
