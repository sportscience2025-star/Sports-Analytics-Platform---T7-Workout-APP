/**
 * src/services/api/elite-sources-client.ts
 * Client BFF Thin-Client per la suite scientifica Club (Livello 3):
 * - Indicatori di qualità accademica CEBM Oxford (I-V) e Quartili JCR certificati (Q1-Q4)
 * - Bollettino settimanale accademico filtrato per discipline del club
 * - AI Studio lato server (sintesi esecutiva, versione atleta, traduzione tecnica)
 * - Streaming SSE del Chatbot documentale (client condiviso con l'assistente globale del club)
 * - Sincronizzazione 1-Click verso RagIngestionService (Bunker cifrato, vettori a 768 dimensioni)
 *   con accodamento automatico offline su SyncQueueService.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 04: Rigore scientifico CEBM e distinzione da piani commerciali.
 * - Regola 11: Nessun quartile inventato; messaggi leggibili in italiano corretto.
 */

import { scientificSources } from '../../data/sources';
import type { CebmEvidenceLevel, JcrQuartile, ScientificSourceRecord } from '../../types/sources';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { SyncQueueService, syncQueueService } from '../storage/sync-queue';
import { BaseBffClient, assertTier3Silo2, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
} from './contracts';
import { computeElapsedLatencyMs, generateUuidV4, nowMs } from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
} from './http-engine-adapter';
import { getApiAuthCallbacks } from './auth-context-registry';

// ============================================================================
// COSTANTI DI ENDPOINT, DIMENSIONI VETTORIALI E PERMESSI (REGOLA 02)
// ============================================================================

export const ENDPOINT_CLUB_SOURCES_BULLETIN = `${API_BASE_PATH}/club/sources/bulletin/latest`;
export const ENDPOINT_CLUB_SOURCES_AI_STUDIO = `${API_BASE_PATH}/club/sources/ai-studio`;
export const ENDPOINT_CLUB_SOURCES_RAG_SYNC = `${API_BASE_PATH}/club/sources/rag-sync`;
export const ENDPOINT_CLUB_CHATBOT_STREAM = `${API_BASE_PATH}/club/chatbot/stream`;

export const RAG_SYNC_EMBEDDING_DIMENSIONS = 768;
export const RAG_SYNC_STORAGE_TARGET = 'silo2_club_bunker' as const;
export const MIME_TEXT_EVENT_STREAM = 'text/event-stream';

export const ALLOWED_RAG_SYNC_ROLES: readonly UserRole[] = Object.freeze([
  'head_coach',
  'sc_coach',
  'physiotherapist',
  'clinical_nutritionist',
  'dietitian',
  'sports_doctor',
  'team_doctor',
  'match_analyst',
  'researcher',
  'admin',
]);

export const VALID_RAG_SYNC_TARGETS = Object.freeze([
  'programming_section_15',
  'data_analysis_section_16',
] as const);

export type RagSyncTargetModule = (typeof VALID_RAG_SYNC_TARGETS)[number];

export const ERR_ELITE_SOURCES_TIER3_ONLY = 'ELITE_SOURCES_TIER3_ONLY';
export const ERR_ELITE_SOURCES_SILO2_REQUIRED = 'ELITE_SOURCES_SILO2_REQUIRED';
export const ERR_INSUFFICIENT_RAG_ROLE = 'INSUFFICIENT_RAG_ROLE';
export const ERR_INVALID_SYNC_TARGET = 'INVALID_SYNC_TARGET';
export const ERR_AI_CLUSTER_BUSY = 'AI_GPU_CLUSTER_BUSY';
export const ERR_RAG_EMBEDDING_FAILED = 'RAG_EMBEDDING_FAILED';
export const ERR_BUNKER_KMS_UNREACHABLE = 'BUNKER_KMS_UNREACHABLE';

const HTTP_STATUS_BAD_REQUEST = 400;
const DEFAULT_BULLETIN_LIMIT = 12;
const SIMULATED_STREAM_CHUNK_DELAY_MS = 35;
const SSE_DATA_PREFIX = 'data:';
const SSE_DONE_SENTINEL = '[DONE]';
const MAX_LOCAL_EXCERPT_CHARS = 240;
const ESTIMATED_CHUNK_CHAR_SIZE = 480;
const MIN_INDEXED_CHUNKS = 3;

const VERIFIED_JCR_QUARTILES: ReadonlySet<string> = new Set<JcrQuartile>(['Q1', 'Q2', 'Q3', 'Q4']);

// ============================================================================
// TIPI E CONTRATTI DTO (FLOW-5C #17)
// ============================================================================

export type CebmRomanLevel = 'I' | 'II' | 'III' | 'IV' | 'V';

export interface CebmDescriptor {
  readonly rawLevel: CebmEvidenceLevel;
  readonly romanLevel: CebmRomanLevel;
  readonly label: string;
  readonly description: string;
}

export interface BulletinDisciplineOption {
  readonly id: string;
  readonly label: string;
  readonly keywords: readonly string[];
}

export const BULLETIN_DISCIPLINE_OPTIONS: readonly BulletinDisciplineOption[] = Object.freeze([
  { id: 'all', label: 'Tutti gli sport', keywords: [] },
  { id: 'football', label: 'Calcio', keywords: ['soccer', 'football', 'calcio', 'team sport', 'squadra'] },
  { id: 'basketball', label: 'Basket', keywords: ['basketball', 'basket', 'jump', 'salto', 'court'] },
  { id: 'athletics', label: 'Atletica', keywords: ['sprint', 'atletica', 'track', 'running', 'velocity', 'velocita'] },
  { id: 'strength', label: 'Forza e Potenza', keywords: ['strength', 'forza', 'power', 'potenza', 'vbt', '1rm', 'squat', 'hypertrophy'] },
  { id: 'rehab', label: 'Riabilitazione', keywords: ['rehab', 'riabilit', 'acl', 'lca', 'injury', 'infortun', 'tendon', 'clinico'] },
  { id: 'nutrition', label: 'Nutrizione', keywords: ['nutrition', 'nutriz', 'protein', 'creatin', 'recovery', 'recupero', 'hydration'] },
]);

export interface WeeklyBulletinRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly disciplineId?: string;
  readonly limit?: number;
  readonly simulateOffline?: boolean;
}

export interface WeeklyBulletinItem {
  readonly source: ScientificSourceRecord;
  readonly publishedWeekLabel: string;
  readonly disciplineMatchLabel: string;
  readonly practiceNote: string;
}

export interface WeeklyBulletinResponse {
  readonly weekLabel: string;
  readonly disciplineId: string;
  readonly generatedAt: string;
  readonly items: readonly WeeklyBulletinItem[];
  readonly totalMatched: number;
}

export type AiStudioMode = 'executive_summary' | 'athlete_simplified' | 'technical_translation';
export type AiStudioLanguage = 'it' | 'en' | 'es' | 'fr' | 'de';

export interface AiStudioRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly paperId: string;
  readonly source: ScientificSourceRecord;
  readonly mode: AiStudioMode;
  readonly targetLanguage?: AiStudioLanguage;
  readonly simulateOffline?: boolean;
}

export interface AiStudioResponse {
  readonly paperId: string;
  readonly mode: AiStudioMode;
  readonly targetLanguage: AiStudioLanguage;
  readonly heading: string;
  readonly content: string;
  readonly keyPoints: readonly string[];
  readonly sourceCitation: string;
  readonly generatedAt: string;
}

export interface StudyChatCitation {
  readonly section: string;
  readonly excerpt: string;
}

export interface StudyChatRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly paperId: string;
  readonly source: ScientificSourceRecord;
  readonly question: string;
  readonly conversationHistory?: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  readonly studyNotesContext?: string;
  readonly simulateOffline?: boolean;
}

export interface StudyChatStreamChunk {
  readonly type: 'delta' | 'citation' | 'done' | 'error';
  readonly text?: string;
  readonly citation?: StudyChatCitation;
  readonly errorMessage?: string;
}

export interface StudyChatCompletionResponse {
  readonly answer: string;
  readonly citations: readonly StudyChatCitation[];
  readonly aborted: boolean;
  readonly completedAt: string;
}

export interface ClubRagSyncRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly userId: string;
  readonly authorizedByRole: UserRole;
  readonly paperId: string;
  readonly sourceTitle: string;
  readonly includePersonalNotes?: boolean;
  readonly includeConceptMap?: boolean;
  readonly targetModules?: readonly RagSyncTargetModule[];
  readonly customTags?: readonly string[];
  readonly simulateOffline?: boolean;
}

export interface ClubRagSyncResponse {
  readonly status: 'synced' | 'queued_offline';
  readonly knowledgeNodeId: string | null;
  readonly queuedTransactionId: string | null;
  readonly idempotencyKey: string;
  readonly indexedChunksCount: number;
  readonly embeddingDimensions: number;
  readonly storageTarget: typeof RAG_SYNC_STORAGE_TARGET;
  readonly crossLinkedModules: Readonly<Record<RagSyncTargetModule, 'active' | 'queued' | 'inactive'>>;
  readonly message: string;
  readonly timestamp: string;
}

export interface EliteSourcesClientOptions extends BaseBffClientOptions {
  readonly syncQueue?: SyncQueueService;
  readonly catalog?: readonly ScientificSourceRecord[];
  readonly streamChunkDelayMs?: number;
}

// ============================================================================
// HELPER PURI DI CLASSIFICAZIONE CEBM, VALIDAZIONE JCR, RBAC E PARSING SSE
// ============================================================================

const CEBM_DESCRIPTORS: Readonly<Record<CebmEvidenceLevel, CebmDescriptor>> = Object.freeze({
  '1a': {
    rawLevel: '1a',
    romanLevel: 'I',
    label: 'CEBM I',
    description: 'Revisione sistematica o meta-analisi di studi controllati randomizzati.',
  },
  '1b': {
    rawLevel: '1b',
    romanLevel: 'I',
    label: 'CEBM I',
    description: 'Studio controllato randomizzato individuale ad alta precisione metodologica.',
  },
  '2a': {
    rawLevel: '2a',
    romanLevel: 'II',
    label: 'CEBM II',
    description: 'Revisione sistematica di studi di coorte omogenei.',
  },
  '2b': {
    rawLevel: '2b',
    romanLevel: 'II',
    label: 'CEBM II',
    description: 'Studio di coorte individuale o trial randomizzato di qualità ridotta.',
  },
  '3a': {
    rawLevel: '3a',
    romanLevel: 'III',
    label: 'CEBM III',
    description: 'Revisione sistematica di studi caso-controllo omogenei.',
  },
  '3b': {
    rawLevel: '3b',
    romanLevel: 'III',
    label: 'CEBM III',
    description: 'Studio caso-controllo individuale.',
  },
  '4': {
    rawLevel: '4',
    romanLevel: 'IV',
    label: 'CEBM IV',
    description: 'Serie di casi o studi di coorte e caso-controllo di bassa qualità.',
  },
  '5': {
    rawLevel: '5',
    romanLevel: 'V',
    label: 'CEBM V',
    description: 'Opinione di esperti senza valutazione critica esplicita o modelli fisiologici.',
  },
});

const LANGUAGE_LABELS: Readonly<Record<AiStudioLanguage, string>> = Object.freeze({
  it: 'Italiano',
  en: 'Inglese',
  es: 'Spagnolo',
  fr: 'Francese',
  de: 'Tedesco',
});

/**
 * Converte deterministicamente un livello Oxford CEBM (`1a`..`5`) nel corrispondente livello romano (`I`..`V`).
 *
 * @param level - Livello di evidenza Oxford CEBM opzionale
 * @returns Descrittore completo con numero romano ed etichetta in italiano, oppure `null` se assente
 */
export function mapCebmToRomanLevel(level?: CebmEvidenceLevel): CebmDescriptor | null {
  if (!level) {
    return null;
  }
  return CEBM_DESCRIPTORS[level] ?? null;
}

/**
 * Verifica in modo rigoroso che il quartile bibliometrico ISI JCR provenga da un valore certificato Q1-Q4.
 * Non genera né deduce mai un quartile fittizio.
 *
 * @param value - Valore candidato ricevuto dai metadati dello studio
 * @returns `true` se il valore è esattamente `'Q1' | 'Q2' | 'Q3' | 'Q4'`
 */
export function isVerifiedJcrQuartile(value?: unknown): value is JcrQuartile {
  return typeof value === 'string' && VERIFIED_JCR_QUARTILES.has(value);
}

/**
 * Verifica se un ruolo aziendale è autorizzato alla sincronizzazione 1-Click verso il RAG del club.
 *
 * @param role - Ruolo RBAC corrente
 * @returns `true` per staff tecnico, clinico, ricerca o amministrazione club; `false` per atleti
 */
export function canRoleSyncClubRag(role: UserRole): boolean {
  return ALLOWED_RAG_SYNC_ROLES.includes(role);
}

/**
 * Costruisce una chiave di idempotenza deterministica per la sincronizzazione di uno studio nel RAG del club.
 *
 * @param clubId - Identificativo tenant del club
 * @param paperId - Identificativo univoco dello studio
 * @returns Chiave `rag-sync:<clubId>:<paperId>` normalizzata
 */
export function buildRagSyncIdempotencyKey(clubId: string, paperId: string): string {
  return `rag-sync:${clubId.trim()}:${paperId.trim()}`;
}

/**
 * Formatta una stringa sintetica dell'etichetta settimana corrente in italiano (es. `Settimana 52 · 2026`).
 *
 * @param date - Data di riferimento
 * @returns Etichetta settimanale leggibile
 */
function buildCurrentWeekLabel(date: Date = new Date()): string {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const diffDays = Math.floor((date.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000));
  const weekNumber = Math.max(1, Math.min(53, Math.ceil((diffDays + startOfYear.getUTCDay() + 1) / 7)));
  return `Settimana ${weekNumber} · ${date.getUTCFullYear()}`;
}

/**
 * Attende un breve intervallo rispettando l'annullamento tramite `AbortSignal`.
 *
 * @param delayMs - Ritardo in millisecondi
 * @param signal - Segnale di interruzione opzionale
 */
function waitWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort);
      resolve();
    }, delayMs);
    const handleAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

/**
 * Analizza in modo resiliente uno stream SSE (`text/event-stream`) contenente righe `data: {...}`.
 * Riutilizzabile sia dal chatbot documentale del modulo Fonti sia dall'assistente globale del club.
 *
 * @param stream - `ReadableStream<Uint8Array>` restituito da `fetch`
 * @param onEvent - Callback invocata per ogni evento JSON decodificato
 * @param signal - Segnale opzionale per interrompere la lettura dello stream
 */
export async function parseSseDataStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (chunk: StudyChatStreamChunk) => void,
  signal?: AbortSignal
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processLine = (rawLine: string): boolean => {
    const trimmed = rawLine.trim();
    if (!trimmed || !trimmed.startsWith(SSE_DATA_PREFIX)) {
      return false;
    }
    const payload = trimmed.slice(SSE_DATA_PREFIX.length).trim();
    if (!payload) {
      return false;
    }
    if (payload === SSE_DONE_SENTINEL) {
      onEvent({ type: 'done' });
      return true;
    }
    try {
      const parsed: unknown = JSON.parse(payload);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        const eventType = record.type;
        if (eventType === 'delta' && typeof record.text === 'string') {
          onEvent({ type: 'delta', text: record.text });
        } else if (eventType === 'citation' && typeof record.citation === 'object' && record.citation !== null) {
          const cit = record.citation as Record<string, unknown>;
          if (typeof cit.section === 'string' && typeof cit.excerpt === 'string') {
            onEvent({
              type: 'citation',
              citation: { section: cit.section, excerpt: cit.excerpt },
            });
          }
        } else if (eventType === 'done') {
          onEvent({ type: 'done' });
          return true;
        } else if (eventType === 'error' && typeof record.errorMessage === 'string') {
          onEvent({ type: 'error', errorMessage: record.errorMessage });
          return true;
        } else if (typeof record.text === 'string') {
          onEvent({ type: 'delta', text: record.text });
        }
      }
    } catch {
      onEvent({ type: 'delta', text: payload });
    }
    return false;
  };

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel();
        return;
      }
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const finished = processLine(line);
        if (finished) {
          await reader.cancel();
          return;
        }
      }
    }
    if (buffer.trim().length > 0) {
      processLine(buffer);
    }
    onEvent({ type: 'done' });
  } finally {
    reader.releaseLock();
  }
}

/**
 * Estrae una nota applicativa sintetica da uno studio senza inventare dati esterni.
 *
 * @param source - Record dello studio scientifico
 * @returns Testo breve pronto per la card del bollettino
 */
function buildPracticeNote(source: ScientificSourceRecord): string {
  if (source.practicalTakeaways && source.practicalTakeaways.length > 0) {
    return source.practicalTakeaways[0];
  }
  if (source.keyFindings && source.keyFindings.length > 0) {
    return source.keyFindings[0];
  }
  const abstract = (source.abstract || '').trim();
  if (abstract.length <= MAX_LOCAL_EXCERPT_CHARS) {
    return abstract || 'Evidenza indicizzata disponibile per la consultazione integrale.';
  }
  return `${abstract.slice(0, MAX_LOCAL_EXCERPT_CHARS).trim()}...`;
}

/**
 * Verifica se uno studio corrisponde alla disciplina selezionata nel bollettino.
 *
 * @param source - Record scientifico
 * @param option - Filtro disciplina attivo
 * @returns `true` se lo studio rientra nel filtro
 */
function matchesBulletinDiscipline(
  source: ScientificSourceRecord,
  option: BulletinDisciplineOption
): boolean {
  if (option.id === 'all' || option.keywords.length === 0) {
    return true;
  }
  const haystack = [
    source.title,
    source.area,
    source.trainingCategory ?? '',
    source.abstract,
    ...(source.muscleTargets ?? []),
    ...(source.rules?.sports ?? []),
  ]
    .join(' ')
    .toLowerCase();

  return option.keywords.some((kw) => haystack.includes(kw));
}

/**
 * Verifica se un errore di rete/offline giustifica il fallback sulla coda offline `SyncQueueService`.
 *
 * @param error - Eccezione catturata
 * @returns `true` se errore di rete o timeout
 */
function isRetryableOfflineError(error: unknown): boolean {
  if (!(error instanceof ApiGatewayError)) {
    return false;
  }
  return error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT;
}

// ============================================================================
// CLIENT BFF THIN-CLIENT (FLOW-5C #17 — PIANO CLUB)
// ============================================================================

/**
 * Client Thin-Client per gli strumenti scientifici del Piano Club:
 * Bollettino settimanale, AI Studio, Chatbot documentale SSE e sincronizzazione 1-Click RAG.
 */
export class EliteSourcesClient extends BaseBffClient {
  private readonly syncQueue: SyncQueueService;
  private readonly catalog: readonly ScientificSourceRecord[];
  private readonly streamChunkDelayMs: number;

  /**
   * Crea un'istanza di `EliteSourcesClient`.
   *
   * @param options - Opzioni di rete, catalogo di fallback sandbox e coda offline
   */
  public constructor(options: EliteSourcesClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
    this.syncQueue = options.syncQueue ?? syncQueueService;
    this.catalog = options.catalog ?? scientificSources;
    this.streamChunkDelayMs =
      options.streamChunkDelayMs !== undefined && options.streamChunkDelayMs >= 0
        ? options.streamChunkDelayMs
        : SIMULATED_STREAM_CHUNK_DELAY_MS;
  }

  /**
   * Valida i vincoli di piano e isolamento per gli endpoint scientifici riservati al Club.
   */
  private assertClubScope(
    tier: TierLevel,
    siloPartition: DataSiloPartition,
    requestId: string,
    endpoint: string
  ): void {
    assertTier3Silo2({
      tier,
      siloPartition,
      requestId,
      endpoint,
      tierErrorCode: ERR_ELITE_SOURCES_TIER3_ONLY,
      siloErrorCode: ERR_ELITE_SOURCES_SILO2_REQUIRED,
      tierErrorMessage: 'Funzionalità riservata al Piano Club.',
      siloErrorMessage: 'Operazione consentita esclusivamente nello spazio riservato del Club.',
    });
  }

  /**
   * Recupera il Bollettino Settimanale Accademico filtrato per disciplina sportiva.
   *
   * @param request - Parametri tenant e filtro disciplina
   * @returns Rassegna settimanale ordinata per anno e autorevolezza metodologica
   */
  public async getWeeklyBulletin(
    request: WeeklyBulletinRequest
  ): Promise<EngineApiResponse<WeeklyBulletinResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_SOURCES_BULLETIN);

    const disciplineId = request.disciplineId?.trim() || 'all';
    const limit = request.limit && request.limit > 0 ? request.limit : DEFAULT_BULLETIN_LIMIT;

    if (this.shouldUseCloud(request.simulateOffline)) {
      const query = `?sport=${encodeURIComponent(disciplineId)}&limit=${encodeURIComponent(String(limit))}`;
      return this.getJson<WeeklyBulletinResponse>(`${ENDPOINT_CLUB_SOURCES_BULLETIN}${query}`, {
        clubId: request.clubId,
        siloPartition: SILO2_CLUB_BUNKER,
        requestId,
      });
    }

    const option =
      BULLETIN_DISCIPLINE_OPTIONS.find((item) => item.id === disciplineId) ??
      BULLETIN_DISCIPLINE_OPTIONS[0];
    const weekLabel = buildCurrentWeekLabel();

    const matched = this.catalog
      .filter((src) => matchesBulletinDiscipline(src, option))
      .slice()
      .sort((a, b) => {
        if (b.year !== a.year) {
          return b.year - a.year;
        }
        const aCebm = a.cebmLevel ?? '5';
        const bCebm = b.cebmLevel ?? '5';
        return aCebm.localeCompare(bCebm);
      });

    const items: WeeklyBulletinItem[] = matched.slice(0, limit).map((source) => ({
      source,
      publishedWeekLabel: weekLabel,
      disciplineMatchLabel: option.id === 'all' ? source.area || 'Multidisciplinare' : option.label,
      practiceNote: buildPracticeNote(source),
    }));

    return this.buildLocalResponse<WeeklyBulletinResponse>(
      {
        weekLabel,
        disciplineId: option.id,
        generatedAt: new Date().toISOString(),
        items,
        totalMatched: matched.length,
      },
      startMs,
      requestId
    );
  }

  /**
   * Esegue un'elaborazione AI Studio lato server sullo studio selezionato
   * (sintesi esecutiva, spiegazione semplificata per atleta o traduzione tecnica).
   *
   * @param request - Studio target, modalità di elaborazione e lingua richiesta
   * @returns Testo elaborato strutturato con citazione esplicita della fonte
   */
  public async requestAiStudioAction(
    request: AiStudioRequest
  ): Promise<EngineApiResponse<AiStudioResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_SOURCES_AI_STUDIO);

    const targetLanguage: AiStudioLanguage = request.targetLanguage ?? 'it';

    if (this.shouldUseCloud(request.simulateOffline)) {
      return this.postJson<
        { readonly paperId: string; readonly mode: AiStudioMode; readonly targetLanguage: AiStudioLanguage },
        AiStudioResponse
      >(
        ENDPOINT_CLUB_SOURCES_AI_STUDIO,
        {
          paperId: request.paperId,
          mode: request.mode,
          targetLanguage,
        },
        {
          clubId: request.clubId,
          siloPartition: SILO2_CLUB_BUNKER,
          requestId,
        }
      );
    }

    const { source } = request;
    const cebm = mapCebmToRomanLevel(source.cebmLevel);
    const citation = `${source.authors} (${source.year}), ${source.journal}`;
    const langLabel = LANGUAGE_LABELS[targetLanguage];
    const baseNote = buildPracticeNote(source);

    let heading: string;
    let content: string;
    let keyPoints: string[];

    if (request.mode === 'athlete_simplified') {
      heading = 'Versione semplificata per l’atleta';
      content = `In parole semplici, questa ricerca di ${source.journal} (${source.year}) approfondisce "${source.title}". Il messaggio operativo per la preparazione è chiaro: ${baseNote}`;
      keyPoints = [
        `Obiettivo pratico: migliorare la qualità del lavoro in ${source.trainingCategory ?? source.area}.`,
        'Seguire la progressione indicata dallo staff evitando aumenti improvvisi di carico.',
        'Riferire sempre fatica percepita e recupero al preparatore o al medico di squadra.',
      ];
    } else if (request.mode === 'technical_translation') {
      heading = `Traduzione tecnica (${langLabel})`;
      content =
        targetLanguage === 'it'
          ? `Sintesi tecnica in italiano dello studio "${source.title}" (${source.journal}, ${source.year}): ${source.abstract}`
          : `[${langLabel}] Adattamento tecnico strutturato della pubblicazione "${source.title}" (${source.journal}, ${source.year}) pronto per la condivisione con staff internazionale.`;
      keyPoints = [
        `Classificazione metodologica: ${cebm ? `${cebm.label} (${cebm.rawLevel})` : 'Da validare su scheda completa'}.`,
        `Area scientifica: ${source.area}.`,
        `Terminologia preservata per unità di misura del Sistema Internazionale e parametri di carico.`,
      ];
    } else {
      heading = 'Sintesi esecutiva per lo staff';
      content = `Lo studio "${source.title}" (${source.journal}, ${source.year}) fornisce evidenza ${cebm ? `di livello ${cebm.label}` : 'peer-reviewed'} nell’area ${source.area}. ${baseNote}`;
      keyPoints = [
        ...(source.keyFindings && source.keyFindings.length > 0
          ? source.keyFindings.slice(0, 3)
          : [`Evidenza principale estratta dall’abstract: ${baseNote}`]),
        ...(source.practicalTakeaways && source.practicalTakeaways.length > 0
          ? source.practicalTakeaways.slice(0, 2)
          : ['Applicabile come riferimento per la calibrazione dei microcicli settimanali.']),
      ];
    }

    return this.buildLocalResponse<AiStudioResponse>(
      {
        paperId: request.paperId,
        mode: request.mode,
        targetLanguage,
        heading,
        content,
        keyPoints,
        sourceCitation: citation,
        generatedAt: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }

  /**
   * Interroga il Chatbot documentale contestuale via stream SSE condiviso (`POST /api/v1/club/chatbot/stream`).
   * Supporta l'interruzione anticipata tramite `AbortSignal`.
   *
   * @param request - Domanda contestuale allo studio e cronologia recente
   * @param onChunk - Callback invocata ad ogni frammento o citazione ricevuta dallo stream
   * @param signal - Segnale opzionale per interrompere la generazione
   * @returns Risposta completa aggregata con citazioni di sezione
   */
  public async streamStudyChat(
    request: StudyChatRequest,
    onChunk: (chunk: StudyChatStreamChunk) => void,
    signal?: AbortSignal
  ): Promise<EngineApiResponse<StudyChatCompletionResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_CHATBOT_STREAM);

    if (this.shouldUseCloud(request.simulateOffline) && this.fetchImpl) {
      const headers: Record<string, string> = {
        [HEADER_ACCEPT]: MIME_TEXT_EVENT_STREAM,
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
        [HEADER_CLUB_TENANT_ID]: request.clubId,
      };
      const authToken = await getApiAuthCallbacks().getAuthToken?.();
      if (typeof authToken === 'string' && authToken.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${authToken.trim()}`;
      }

      const response = await this.fetchImpl(`${this.baseUrl}${ENDPOINT_CLUB_CHATBOT_STREAM}`, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify({
          contextType: 'scientific_source',
          paperId: request.paperId,
          question: request.question,
          conversationHistory: request.conversationHistory ?? [],
          studyNotesContext: request.studyNotesContext ?? '',
        }),
        signal,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: mapped.defaultMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint: ENDPOINT_CLUB_CHATBOT_STREAM,
        });
      }

      let answer = '';
      const citations: StudyChatCitation[] = [];

      if (response.body) {
        await parseSseDataStream(
          response.body,
          (chunk) => {
            if (chunk.type === 'delta' && chunk.text) {
              answer += chunk.text;
            } else if (chunk.type === 'citation' && chunk.citation) {
              citations.push(chunk.citation);
            }
            onChunk(chunk);
          },
          signal
        );
      } else {
        const text = await response.text();
        answer = text;
        onChunk({ type: 'delta', text });
        onChunk({ type: 'done' });
      }

      return {
        data: {
          answer,
          citations,
          aborted: Boolean(signal?.aborted),
          completedAt: new Date().toISOString(),
        },
        executionSource: EXECUTION_SOURCE_CLOUD,
        latencyMs: computeElapsedLatencyMs(startMs),
        requestId,
      };
    }

    // Simulazione locale progressiva SSE per sviluppo e collaudo offline
    const { source, question } = request;
    const cebm = mapCebmToRomanLevel(source.cebmLevel);
    const practiceNote = buildPracticeNote(source);
    const abstractExcerpt = (source.abstract || '').slice(0, MAX_LOCAL_EXCERPT_CHARS).trim();

    const segments = [
      `In riferimento allo studio "${source.title}" (${source.journal}, ${source.year}), `,
      `rispondendo a "${question.trim()}": `,
      `${practiceNote} `,
      cebm
        ? `Il livello metodologico riportato è ${cebm.label} (${cebm.description}).`
        : 'Si raccomanda di verificare i dettagli metodologici nella sezione originale.',
    ];

    let answer = '';
    for (const segment of segments) {
      if (signal?.aborted) {
        return this.buildLocalResponse<StudyChatCompletionResponse>(
          {
            answer,
            citations: [],
            aborted: true,
            completedAt: new Date().toISOString(),
          },
          startMs,
          requestId
        );
      }
      answer += segment;
      onChunk({ type: 'delta', text: segment });
      await waitWithAbort(this.streamChunkDelayMs, signal);
    }

    const citations: StudyChatCitation[] = [
      {
        section: 'Abstract e risultati principali',
        excerpt: abstractExcerpt || practiceNote,
      },
      {
        section: 'Applicazione operativa',
        excerpt: `Riferimento bibliografico: ${source.authors} (${source.year}), ${source.journal}.`,
      },
    ];

    for (const citation of citations) {
      if (signal?.aborted) {
        break;
      }
      onChunk({ type: 'citation', citation });
    }

    if (!signal?.aborted) {
      onChunk({ type: 'done' });
    }

    return this.buildLocalResponse<StudyChatCompletionResponse>(
      {
        answer,
        citations,
        aborted: Boolean(signal?.aborted),
        completedAt: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }

  /**
   * Sincronizza con un clic uno studio scientifico nel RAG del club (`POST /api/v1/club/sources/rag-sync`).
   * Verifica permessi di ruolo, validità dei moduli target e gestisce il fallback offline su `SyncQueueService`.
   *
   * @param request - Parametri di sincronizzazione e opzioni di inclusione note/mappe
   * @returns Esito sincronizzazione (`synced` o `queued_offline`) con metadati vettoriali
   */
  public async syncSourceToClubRag(
    request: ClubRagSyncRequest
  ): Promise<EngineApiResponse<ClubRagSyncResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_SOURCES_RAG_SYNC);

    if (!canRoleSyncClubRag(request.authorizedByRole)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo i membri dello staff tecnico, clinico o ricerca possono sincronizzare studi nel RAG del team.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_SOURCES_RAG_SYNC,
        details: {
          errorCode: ERR_INSUFFICIENT_RAG_ROLE,
          role: request.authorizedByRole,
        },
      });
    }

    const targetModules = request.targetModules ?? VALID_RAG_SYNC_TARGETS;
    const hasInvalidTarget =
      targetModules.length === 0 ||
      targetModules.some((target) => !VALID_RAG_SYNC_TARGETS.includes(target));

    if (hasInvalidTarget) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'I moduli di destinazione selezionati per la sincronizzazione RAG non sono validi.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_SOURCES_RAG_SYNC,
        details: {
          errorCode: ERR_INVALID_SYNC_TARGET,
          targetModules,
        },
      });
    }

    const idempotencyKey = buildRagSyncIdempotencyKey(request.clubId, request.paperId);
    const payload = {
      paper_id: request.paperId,
      club_id: request.clubId,
      authorized_by_role: request.authorizedByRole,
      sync_options: {
        include_personal_notes: Boolean(request.includePersonalNotes),
        include_concept_map: Boolean(request.includeConceptMap),
        target_modules: [...targetModules],
      },
      custom_tags: request.customTags ? [...request.customTags] : [],
    };

    const crossLinkedModules: Record<RagSyncTargetModule, 'active' | 'queued' | 'inactive'> = {
      programming_section_15: targetModules.includes('programming_section_15') ? 'active' : 'inactive',
      data_analysis_section_16: targetModules.includes('data_analysis_section_16') ? 'active' : 'inactive',
    };

    const queueOffline = async (): Promise<EngineApiResponse<ClubRagSyncResponse>> => {
      const queuedTransactionId = await this.syncQueue.enqueue({
        idempotencyKey,
        endpoint: ENDPOINT_CLUB_SOURCES_RAG_SYNC,
        method: 'POST',
        payload,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: request.clubId,
        userId: request.userId,
      });

      const queuedLinks: Record<RagSyncTargetModule, 'active' | 'queued' | 'inactive'> = {
        programming_section_15: targetModules.includes('programming_section_15') ? 'queued' : 'inactive',
        data_analysis_section_16: targetModules.includes('data_analysis_section_16') ? 'queued' : 'inactive',
      };

      return this.buildLocalResponse<ClubRagSyncResponse>(
        {
          status: 'queued_offline',
          knowledgeNodeId: null,
          queuedTransactionId,
          idempotencyKey,
          indexedChunksCount: 0,
          embeddingDimensions: RAG_SYNC_EMBEDDING_DIMENSIONS,
          storageTarget: RAG_SYNC_STORAGE_TARGET,
          crossLinkedModules: queuedLinks,
          message: 'Connessione assente: sincronizzazione inserita in coda e pronta al ripristino della rete.',
          timestamp: new Date().toISOString(),
        },
        startMs,
        requestId
      );
    };

    if (this.isRuntimeOffline(request.simulateOffline)) {
      return queueOffline();
    }

    if (this.cloudEnabled && this.fetchImpl) {
      try {
        return await this.postJson<typeof payload, ClubRagSyncResponse>(
          ENDPOINT_CLUB_SOURCES_RAG_SYNC,
          payload,
          {
            clubId: request.clubId,
            siloPartition: SILO2_CLUB_BUNKER,
            requestId,
            idempotencyKey,
          }
        );
      } catch (error: unknown) {
        if (isRetryableOfflineError(error)) {
          return queueOffline();
        }
        throw error;
      }
    }

    const catalogMatch = this.catalog.find((src) => src.id === request.paperId);
    const contentLength = (catalogMatch?.abstract?.length ?? ESTIMATED_CHUNK_CHAR_SIZE * 2) +
      (request.includePersonalNotes ? ESTIMATED_CHUNK_CHAR_SIZE : 0) +
      (request.includeConceptMap ? ESTIMATED_CHUNK_CHAR_SIZE : 0);
    const indexedChunksCount = Math.max(
      MIN_INDEXED_CHUNKS,
      Math.ceil(contentLength / ESTIMATED_CHUNK_CHAR_SIZE)
    );

    return this.buildLocalResponse<ClubRagSyncResponse>(
      {
        status: 'synced',
        knowledgeNodeId: `kn_${requestId.slice(0, 8)}`,
        queuedTransactionId: null,
        idempotencyKey,
        indexedChunksCount,
        embeddingDimensions: RAG_SYNC_EMBEDDING_DIMENSIONS,
        storageTarget: RAG_SYNC_STORAGE_TARGET,
        crossLinkedModules,
        message: 'Studio integrato con successo nel RAG del team.',
        timestamp: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }
}

/**
 * Crea una nuova istanza configurabile di `EliteSourcesClient`.
 *
 * @param options - Opzioni facoltative di configurazione e test
 * @returns Istanza di `EliteSourcesClient`
 */
export function createEliteSourcesClient(options?: EliteSourcesClientOptions): EliteSourcesClient {
  return new EliteSourcesClient(options);
}

export const eliteSourcesClient = new EliteSourcesClient();
