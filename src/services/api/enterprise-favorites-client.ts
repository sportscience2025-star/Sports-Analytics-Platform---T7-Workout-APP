/**
 * src/services/api/enterprise-favorites-client.ts
 * Client BFF Thin-Client per i Preferiti Enterprise All-in-One (FLOW-6C #18 — Piano Club).
 *
 * Architettura di sicurezza:
 * - Isolamento rigoroso su `silo2_club_bunker` tramite `assertTier3Silo2`.
 * - ZERO filtraggio di sicurezza client-side (`MedicalSecretRlsFilter`): nella modalità cloud,
 *   tutti i nodi e record `CLINICAL_GDPR_ART9` sono filtrati a monte da PostgreSQL
 *   `FORCE ROW LEVEL SECURITY` (`RLS-Before-LLM`). La sandbox locale replica esattamente
 *   lo stesso predicato silenzioso in memoria prima di restituire la risposta al chiamante,
 *   senza mai scrivere dati clinici su `STORE_FAVORITES_CACHE` del browser.
 * - Include `clinical_nutritionist` e `dietitian` tramite `isClinicalStaff(role)`.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import {
  SENSITIVITY_CLINICAL,
  SENSITIVITY_STANDARD,
  SILO2_CLUB_BUNKER,
  isBunkerStaffRole,
  isClinicalStaff,
  type DataSiloPartition,
  type SensitivityClass,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, assertTier3Silo2, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, LIMITI LTREE E CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_CLUB_FAVORITES = `${API_BASE_PATH}/club/favorites`;
export const ENDPOINT_CLUB_FAVORITES_TREES = `${API_BASE_PATH}/club/favorites/trees`;
export const ENDPOINT_CLUB_FAVORITES_SEARCH = `${API_BASE_PATH}/club/favorites/search`;
export const ENDPOINT_CLUB_FAVORITES_PIN = `${API_BASE_PATH}/club/favorites/pin`;

export const ENTERPRISE_EMBEDDING_DIMENSIONS = 768;
export const MAX_LTREE_DEPTH = 8;
export const MAX_LTREE_LABEL_LENGTH = 48;

export const ERR_ENTERPRISE_FAV_TIER3_ONLY = 'ENTERPRISE_FAV_TIER3_ONLY';
export const ERR_ENTERPRISE_FAV_SILO2_REQUIRED = 'ENTERPRISE_FAV_SILO2_REQUIRED';
export const ERR_ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED = 'ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED';
export const ERR_ENTERPRISE_FAV_TEAM_WRITE_FORBIDDEN = 'ENTERPRISE_FAV_TEAM_WRITE_FORBIDDEN';
export const ERR_ENTERPRISE_FAV_INVALID_LTREE_PATH = 'ENTERPRISE_FAV_INVALID_LTREE_PATH';

const LTREE_PATH_REGEX = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
const HTTP_STATUS_BAD_REQUEST = 400;
const HTTP_STATUS_NOT_FOUND = 404;

// ============================================================================
// CONTRATTI DTO (FLOW-6C #18)
// ============================================================================

export type EnterpriseFavoriteScope = 'PERSONAL' | 'TEAM_STAFF';

export type EnterpriseFavoriteDomain =
  | 'video_4k'
  | 'seasonal_program'
  | 'data_analysis_readiness'
  | 'scientific_source'
  | 'staff_rag_doc'
  | 'clinical_report';

export interface LtreeFolderNode {
  readonly nodeId: string;
  readonly path: string;
  readonly label: string;
  readonly parentPath: string | null;
  readonly scope: EnterpriseFavoriteScope;
  readonly ownerUserId: string;
  readonly sensitivityClass: SensitivityClass;
  readonly itemCount: number;
}

export interface EnterpriseFavoriteItem {
  readonly bookmarkId: string;
  readonly scope: EnterpriseFavoriteScope;
  readonly ownerUserId: string;
  readonly domain: EnterpriseFavoriteDomain;
  readonly resourceId: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly treePath: string;
  readonly isPinned: boolean;
  readonly pinPriority: number;
  readonly sensitivityClass: SensitivityClass;
  readonly tags: readonly string[];
  readonly targetHash: string;
  readonly updatedAt: string;
}

export interface EnterpriseFavoritesContext {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly userId: string;
  readonly role: UserRole;
  readonly scope: EnterpriseFavoriteScope;
}

export interface EnterpriseWorkspaceRequest extends EnterpriseFavoritesContext {
  readonly treePath?: string | null;
  readonly domain?: EnterpriseFavoriteDomain | 'all';
}

export interface EnterpriseWorkspaceResponse {
  readonly scope: EnterpriseFavoriteScope;
  readonly trees: readonly LtreeFolderNode[];
  readonly pinnedItems: readonly EnterpriseFavoriteItem[];
  readonly items: readonly EnterpriseFavoriteItem[];
  readonly totalCount: number;
}

export interface CreateLtreeNodeRequest extends EnterpriseFavoritesContext {
  readonly parentPath: string | null;
  readonly label: string;
  readonly sensitivityClass?: SensitivityClass;
}

export interface SaveEnterpriseItemRequest extends EnterpriseFavoritesContext {
  readonly domain: EnterpriseFavoriteDomain;
  readonly resourceId: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly treePath: string;
  readonly isPinned?: boolean;
  readonly pinPriority?: number;
  readonly sensitivityClass?: SensitivityClass;
  readonly tags?: readonly string[];
  readonly targetHash?: string;
}

export interface ToggleTeamPinRequest extends EnterpriseFavoritesContext {
  readonly bookmarkId: string;
  readonly isPinned: boolean;
  readonly pinPriority?: number;
}

export interface DeleteEnterpriseItemRequest extends EnterpriseFavoritesContext {
  readonly bookmarkId: string;
}

export interface EnterpriseHybridSearchRequest extends EnterpriseFavoritesContext {
  readonly query: string;
  readonly treePath?: string | null;
  readonly domain?: EnterpriseFavoriteDomain | 'all';
}

export interface EnterpriseHybridSearchResponse {
  readonly query: string;
  readonly scope: EnterpriseFavoriteScope;
  readonly embeddingDimensions: number;
  readonly usedSemanticFallback: boolean;
  readonly items: readonly EnterpriseFavoriteItem[];
  readonly totalCount: number;
}

// ============================================================================
// HELPER PURI LTREE & AUTORIZZAZIONE CLINICA (DELEGA A isClinicalStaff)
// ============================================================================

/**
 * Valida la sintassi di un percorso gerarchico `ltree` e ne verifica la profondità massima.
 */
export function isValidLtreePath(path: string): boolean {
  const clean = (path || '').trim();
  if (!clean || !LTREE_PATH_REGEX.test(clean)) {
    return false;
  }
  return clean.split('.').length <= MAX_LTREE_DEPTH;
}

/**
 * Costruisce un percorso figlio `ltree` normalizzato a partire dal genitore e dall'etichetta umana.
 */
export function buildLtreeChildPath(parentPath: string | null, rawLabel: string): string {
  const segment = (rawLabel || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_LTREE_LABEL_LENGTH);

  const safeSegment = segment || 'cartella';
  if (!parentPath || !parentPath.trim()) {
    return safeSegment;
  }
  return `${parentPath.trim()}.${safeSegment}`;
}

/**
 * Verifica se il ruolo corrente è autorizzato dalla policy server-side a leggere/scrivere
 * record classificati `CLINICAL_GDPR_ART9` (include nutrizionisti clinici e dietisti).
 */
export function isRoleAuthorizedForClinicalRls(role: UserRole): boolean {
  return isClinicalStaff(role);
}

/**
 * Risolve l'hash di navigazione predefinito per un dominio All-in-One.
 */
function resolveDefaultTargetHash(domain: EnterpriseFavoriteDomain): string {
  switch (domain) {
    case 'video_4k':
      return '#catalogo';
    case 'seasonal_program':
      return '#programmazione';
    case 'data_analysis_readiness':
      return '#analisi';
    case 'scientific_source':
      return '#fonti';
    case 'staff_rag_doc':
      return '#rag';
    case 'clinical_report':
      return '#roster';
  }
}

/**
 * Verifica il predicato di visibilità RLS silenzioso (GDPR Art. 9) su un nodo o item.
 */
function passesServerRlsSelect(params: {
  readonly recordScope: EnterpriseFavoriteScope;
  readonly recordOwnerUserId: string;
  readonly sensitivityClass: SensitivityClass;
  readonly requestedScope: EnterpriseFavoriteScope;
  readonly requestingUserId: string;
  readonly requestingRole: UserRole;
}): boolean {
  if (params.recordScope !== params.requestedScope) {
    return false;
  }
  if (params.requestedScope === 'PERSONAL') {
    return params.recordOwnerUserId === params.requestingUserId;
  }
  if (params.sensitivityClass === SENSITIVITY_CLINICAL) {
    return isRoleAuthorizedForClinicalRls(params.requestingRole);
  }
  return true;
}

// ============================================================================
// SEED SANDBOX SERVER-SIDE (IN-MEMORY ONLY — MAI SCRITTO IN favorites_cache)
// ============================================================================

interface SeedTreeRecord {
  readonly nodeId: string;
  readonly path: string;
  readonly label: string;
  readonly parentPath: string | null;
  readonly scope: EnterpriseFavoriteScope;
  readonly ownerUserId: string;
  readonly sensitivityClass: SensitivityClass;
}

function createDefaultSeedTrees(): SeedTreeRecord[] {
  return [
    {
      nodeId: 'tree_s26',
      path: 'stagione_2026',
      label: 'Stagione 2026-27',
      parentPath: null,
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      sensitivityClass: SENSITIVITY_STANDARD,
    },
    {
      nodeId: 'tree_s26_first',
      path: 'stagione_2026.prima_squadra',
      label: 'Prima Squadra',
      parentPath: 'stagione_2026',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      sensitivityClass: SENSITIVITY_STANDARD,
    },
    {
      nodeId: 'tree_s26_prev',
      path: 'stagione_2026.prima_squadra.prevenzione',
      label: 'Prevenzione Infortuni',
      parentPath: 'stagione_2026.prima_squadra',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      sensitivityClass: SENSITIVITY_STANDARD,
    },
    {
      nodeId: 'tree_s26_med',
      path: 'stagione_2026.area_sanitaria',
      label: 'Referti e Area Sanitaria',
      parentPath: 'stagione_2026',
      scope: 'TEAM_STAFF',
      ownerUserId: 'doctor_system',
      sensitivityClass: SENSITIVITY_CLINICAL,
    },
  ];
}

function createDefaultSeedItems(): EnterpriseFavoriteItem[] {
  const nowIso = '2026-12-24T09:00:00.000Z';
  return [
    {
      bookmarkId: 'efav_pin_1',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      domain: 'video_4k',
      resourceId: 'vid_4k_md1_warmup',
      title: 'Routine pre-attivazione Matchday-1 (4K)',
      subtitle: 'Sequenza di mobilità e potenziamento neuromuscolare',
      treePath: 'stagione_2026.prima_squadra',
      isPinned: true,
      pinPriority: 100,
      sensitivityClass: SENSITIVITY_STANDARD,
      tags: ['matchday', 'attivazione', 'prima-squadra'],
      targetHash: '#catalogo',
      updatedAt: nowIso,
    },
    {
      bookmarkId: 'efav_pin_2',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      domain: 'data_analysis_readiness',
      resourceId: 'rep_cmj_readiness_w52',
      title: 'Report readiness e salti CMJ settimanali',
      subtitle: 'Monitoraggio carichi e asimmetrie post-partita',
      treePath: 'stagione_2026.prima_squadra.prevenzione',
      isPinned: true,
      pinPriority: 90,
      sensitivityClass: SENSITIVITY_STANDARD,
      tags: ['readiness', 'cmj', 'carichi'],
      targetHash: '#analisi',
      updatedAt: nowIso,
    },
    {
      bookmarkId: 'efav_std_3',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      domain: 'seasonal_program',
      resourceId: 'prog_season_2026_block2',
      title: 'Blocco forza eccentrica ischiocrurali',
      subtitle: 'Programmazione di squadra per prevenzione lesioni',
      treePath: 'stagione_2026.prima_squadra.prevenzione',
      isPinned: false,
      pinPriority: 0,
      sensitivityClass: SENSITIVITY_STANDARD,
      tags: ['ischiocrurali', 'eccentrico', 'prevenzione'],
      targetHash: '#programmazione',
      updatedAt: nowIso,
    },
    {
      bookmarkId: 'efav_std_4',
      scope: 'TEAM_STAFF',
      ownerUserId: 'club_system',
      domain: 'scientific_source',
      resourceId: 'src_hamstring_meta',
      title: 'Meta-analisi protocolli eccentrici prevenzione sprint',
      subtitle: 'Evidenza di livello elevato integrata nel RAG del club',
      treePath: 'stagione_2026.prima_squadra.prevenzione',
      isPinned: false,
      pinPriority: 0,
      sensitivityClass: SENSITIVITY_STANDARD,
      tags: ['fonti', 'sprint', 'prevenzione'],
      targetHash: '#fonti',
      updatedAt: nowIso,
    },
    {
      bookmarkId: 'efav_med_pinned',
      scope: 'TEAM_STAFF',
      ownerUserId: 'doctor_system',
      domain: 'clinical_report',
      resourceId: 'med_mri_knee_confidential',
      title: 'Referto risonanza magnetica ginocchio (riservato)',
      subtitle: 'Valutazione clinica ortopedica riservata allo staff sanitario',
      treePath: 'stagione_2026.area_sanitaria',
      isPinned: true,
      pinPriority: 110,
      sensitivityClass: SENSITIVITY_CLINICAL,
      tags: ['referto', 'risonanza', 'ginocchio'],
      targetHash: '#roster',
      updatedAt: nowIso,
    },
  ];
}

// ============================================================================
// CLIENT BFF THIN-CLIENT ENTERPRISE FAVORITES (FLOW-6C #18)
// ============================================================================

/**
 * Client BFF per l'hub Preferiti Enterprise All-in-One con alberi gerarchici `ltree`,
 * bacheca Team Pinning, ricerca ibrida e segregazione silenziosa del segreto medico lato server.
 */
export class EnterpriseFavoritesClient extends BaseBffClient {
  private readonly treesStore: SeedTreeRecord[];
  private readonly itemsStore: EnterpriseFavoriteItem[];

  /**
   * Crea un'istanza di `EnterpriseFavoritesClient`.
   *
   * @param options - Opzioni opzionali di configurazione rete e timeout
   */
  public constructor(options: BaseBffClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
    this.treesStore = createDefaultSeedTrees();
    this.itemsStore = createDefaultSeedItems();
  }

  private assertClubScope(
    ctx: EnterpriseFavoritesContext,
    requestId: string,
    endpoint: string
  ): void {
    assertTier3Silo2({
      tier: ctx.tier,
      siloPartition: ctx.siloPartition,
      requestId,
      endpoint,
      tierErrorCode: ERR_ENTERPRISE_FAV_TIER3_ONLY,
      siloErrorCode: ERR_ENTERPRISE_FAV_SILO2_REQUIRED,
      tierErrorMessage: 'I Preferiti Enterprise All-in-One sono riservati al Piano Club.',
      siloErrorMessage: 'Operazione consentita esclusivamente nello spazio riservato del Club.',
    });
  }

  private filterVisibleItems(ctx: EnterpriseFavoritesContext): EnterpriseFavoriteItem[] {
    return this.itemsStore.filter((item) =>
      passesServerRlsSelect({
        recordScope: item.scope,
        recordOwnerUserId: item.ownerUserId,
        sensitivityClass: item.sensitivityClass,
        requestedScope: ctx.scope,
        requestingUserId: ctx.userId,
        requestingRole: ctx.role,
      })
    );
  }

  private filterVisibleTrees(
    ctx: EnterpriseFavoritesContext,
    visibleItems: readonly EnterpriseFavoriteItem[]
  ): LtreeFolderNode[] {
    return this.treesStore
      .filter((node) =>
        passesServerRlsSelect({
          recordScope: node.scope,
          recordOwnerUserId: node.ownerUserId,
          sensitivityClass: node.sensitivityClass,
          requestedScope: ctx.scope,
          requestingUserId: ctx.userId,
          requestingRole: ctx.role,
        })
      )
      .map((node) => ({
        ...node,
        itemCount: visibleItems.filter(
          (item) => item.treePath === node.path || item.treePath.startsWith(`${node.path}.`)
        ).length,
      }))
      .sort((a, b) => a.path.localeCompare(b.path, 'it'));
  }

  /**
   * Recupera albero cartelle `ltree`, elementi fissati in evidenza e puntatori All-in-One
   * già filtrati silenziosamente dalla policy RLS server-side.
   */
  public async getWorkspace(
    request: EnterpriseWorkspaceRequest
  ): Promise<EngineApiResponse<EnterpriseWorkspaceResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES);

    if (this.shouldUseCloud()) {
      const qs = new URLSearchParams({ scope: request.scope });
      if (request.treePath) qs.set('tree_path', request.treePath);
      if (request.domain && request.domain !== 'all') qs.set('domain', request.domain);
      return this.getJson<EnterpriseWorkspaceResponse>(`${ENDPOINT_CLUB_FAVORITES}?${qs.toString()}`, {
        clubId: request.clubId,
        siloPartition: SILO2_CLUB_BUNKER,
        requestId,
      });
    }

    const rlsItems = this.filterVisibleItems(request);
    const trees = this.filterVisibleTrees(request, rlsItems);

    const pinnedItems = rlsItems
      .filter((item) => item.isPinned)
      .slice()
      .sort((a, b) => b.pinPriority - a.pinPriority);

    const filteredItems = rlsItems.filter((item) => {
      if (request.treePath && request.treePath.trim().length > 0) {
        const prefix = request.treePath.trim();
        if (item.treePath !== prefix && !item.treePath.startsWith(`${prefix}.`)) {
          return false;
        }
      }
      if (request.domain && request.domain !== 'all' && item.domain !== request.domain) {
        return false;
      }
      return true;
    });

    return this.buildLocalResponse<EnterpriseWorkspaceResponse>(
      {
        scope: request.scope,
        trees,
        pinnedItems,
        items: filteredItems,
        totalCount: filteredItems.length,
      },
      startMs,
      requestId
    );
  }

  /**
   * Crea un nodo cartella gerarchico `ltree` rispettando i controlli di ruolo clinico e team.
   */
  public async createTreeNode(
    request: CreateLtreeNodeRequest
  ): Promise<EngineApiResponse<LtreeFolderNode>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES_TREES);

    if (request.scope === 'TEAM_STAFF' && !isBunkerStaffRole(request.role)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff del club può creare cartelle condivise di squadra.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES_TREES,
        details: { errorCode: ERR_ENTERPRISE_FAV_TEAM_WRITE_FORBIDDEN },
      });
    }

    const sensitivityClass: SensitivityClass = request.sensitivityClass ?? SENSITIVITY_STANDARD;
    if (sensitivityClass === SENSITIVITY_CLINICAL && !isRoleAuthorizedForClinicalRls(request.role)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff sanitario abilitato può creare cartelle cliniche riservate.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES_TREES,
        details: { errorCode: ERR_ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED },
      });
    }

    const path = buildLtreeChildPath(request.parentPath, request.label);
    if (!isValidLtreePath(path)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Percorso gerarchico non valido o profondità massima superata.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES_TREES,
        details: { errorCode: ERR_ENTERPRISE_FAV_INVALID_LTREE_PATH, path },
      });
    }

    const existing = this.treesStore.find((n) => n.scope === request.scope && n.path === path);
    if (existing) {
      return this.buildLocalResponse<LtreeFolderNode>({ ...existing, itemCount: 0 }, startMs, requestId);
    }

    const record: SeedTreeRecord = {
      nodeId: `tree_${generateUuidV4().slice(0, 8)}`,
      path,
      label: request.label.trim() || 'Nuova cartella',
      parentPath: request.parentPath?.trim() || null,
      scope: request.scope,
      ownerUserId: request.userId,
      sensitivityClass,
    };
    this.treesStore.push(record);

    return this.buildLocalResponse<LtreeFolderNode>({ ...record, itemCount: 0 }, startMs, requestId);
  }

  /**
   * Salva un puntatore All-in-One rispettando le policy RLS e `ltree`.
   */
  public async saveItem(
    request: SaveEnterpriseItemRequest
  ): Promise<EngineApiResponse<EnterpriseFavoriteItem>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES);

    if (request.scope === 'TEAM_STAFF' && !isBunkerStaffRole(request.role)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff del club può aggiungere elementi condivisi di squadra.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES,
        details: { errorCode: ERR_ENTERPRISE_FAV_TEAM_WRITE_FORBIDDEN },
      });
    }

    const inferredSensitivity: SensitivityClass =
      request.domain === 'clinical_report'
        ? SENSITIVITY_CLINICAL
        : (request.sensitivityClass ?? SENSITIVITY_STANDARD);

    if (inferredSensitivity === SENSITIVITY_CLINICAL && !isRoleAuthorizedForClinicalRls(request.role)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff sanitario abilitato può salvare referti o contenuti clinici riservati.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES,
        details: { errorCode: ERR_ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED },
      });
    }

    if (!isValidLtreePath(request.treePath)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Percorso cartella di destinazione non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES,
        details: { errorCode: ERR_ENTERPRISE_FAV_INVALID_LTREE_PATH },
      });
    }

    const item: EnterpriseFavoriteItem = {
      bookmarkId: `efav_${generateUuidV4().slice(0, 8)}`,
      scope: request.scope,
      ownerUserId: request.userId,
      domain: request.domain,
      resourceId: request.resourceId.trim(),
      title: request.title.trim() || request.resourceId.trim(),
      subtitle: request.subtitle?.trim(),
      treePath: request.treePath.trim(),
      isPinned: Boolean(request.isPinned),
      pinPriority: request.pinPriority ?? (request.isPinned ? 80 : 0),
      sensitivityClass: inferredSensitivity,
      tags: request.tags ? request.tags.map((t) => t.trim().toLowerCase()).filter(Boolean) : [],
      targetHash: request.targetHash ?? resolveDefaultTargetHash(request.domain),
      updatedAt: new Date().toISOString(),
    };

    this.itemsStore.unshift(item);
    return this.buildLocalResponse<EnterpriseFavoriteItem>(item, startMs, requestId);
  }

  /**
   * Aggiorna lo stato di fissaggio in evidenza (Team Pinning) di un elemento accessibile.
   */
  public async toggleTeamPin(
    request: ToggleTeamPinRequest
  ): Promise<EngineApiResponse<EnterpriseFavoriteItem>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES_PIN);

    const idx = this.itemsStore.findIndex((item) => item.bookmarkId === request.bookmarkId);
    if (idx < 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_NOT_FOUND,
        message: 'Elemento non trovato.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES_PIN,
      });
    }

    const existing = this.itemsStore[idx];
    const allowed = passesServerRlsSelect({
      recordScope: existing.scope,
      recordOwnerUserId: existing.ownerUserId,
      sensitivityClass: existing.sensitivityClass,
      requestedScope: request.scope,
      requestingUserId: request.userId,
      requestingRole: request.role,
    });
    if (!allowed) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_NOT_FOUND,
        message: 'Elemento non trovato.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_FAVORITES_PIN,
      });
    }

    const updated: EnterpriseFavoriteItem = {
      ...existing,
      isPinned: request.isPinned,
      pinPriority: request.isPinned ? (request.pinPriority ?? 95) : 0,
      updatedAt: new Date().toISOString(),
    };
    this.itemsStore[idx] = updated;

    return this.buildLocalResponse<EnterpriseFavoriteItem>(updated, startMs, requestId);
  }

  /**
   * Elimina un puntatore visibile e autorizzato dal ruolo corrente.
   */
  public async deleteItem(
    request: DeleteEnterpriseItemRequest
  ): Promise<EngineApiResponse<{ readonly deleted: boolean }>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES);

    const idx = this.itemsStore.findIndex((item) => item.bookmarkId === request.bookmarkId);
    if (idx < 0) {
      return this.buildLocalResponse({ deleted: false }, startMs, requestId);
    }

    const existing = this.itemsStore[idx];
    const allowed = passesServerRlsSelect({
      recordScope: existing.scope,
      recordOwnerUserId: existing.ownerUserId,
      sensitivityClass: existing.sensitivityClass,
      requestedScope: request.scope,
      requestingUserId: request.userId,
      requestingRole: request.role,
    });
    if (!allowed) {
      return this.buildLocalResponse({ deleted: false }, startMs, requestId);
    }

    this.itemsStore.splice(idx, 1);
    return this.buildLocalResponse({ deleted: true }, startMs, requestId);
  }

  /**
   * Esegue la ricerca ibrida server-side (lessicale `tsvector` + semantica vettoriale 768d)
   * applicando rigorosamente il filtro RLS prima di qualsiasi valutazione sui candidati (`RLS-Before-LLM`).
   */
  public async searchHybrid(
    request: EnterpriseHybridSearchRequest
  ): Promise<EngineApiResponse<EnterpriseHybridSearchResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertClubScope(request, requestId, ENDPOINT_CLUB_FAVORITES_SEARCH);

    if (this.shouldUseCloud()) {
      return this.postJson<
        {
          readonly scope: EnterpriseFavoriteScope;
          readonly query: string;
          readonly tree_path?: string | null;
          readonly domain?: EnterpriseFavoriteDomain | 'all';
        },
        EnterpriseHybridSearchResponse
      >(
        ENDPOINT_CLUB_FAVORITES_SEARCH,
        {
          scope: request.scope,
          query: request.query,
          tree_path: request.treePath ?? null,
          domain: request.domain ?? 'all',
        },
        {
          clubId: request.clubId,
          siloPartition: SILO2_CLUB_BUNKER,
          requestId,
        }
      );
    }

    // Step 1: RLS-Before-LLM — solo record già autorizzati per ruolo e scope
    const authorized = this.filterVisibleItems(request).filter((item) => {
      if (request.treePath && request.treePath.trim().length > 0) {
        const prefix = request.treePath.trim();
        if (item.treePath !== prefix && !item.treePath.startsWith(`${prefix}.`)) {
          return false;
        }
      }
      if (request.domain && request.domain !== 'all' && item.domain !== request.domain) {
        return false;
      }
      return true;
    });

    const queryTokens = request.query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 1);

    const scored = authorized
      .map((item) => {
        if (queryTokens.length === 0) {
          return { item, score: item.isPinned ? 2 : 1 };
        }
        const haystack = [item.title, item.subtitle ?? '', item.tags.join(' '), item.treePath]
          .join(' ')
          .toLowerCase();
        const lexicalHits = queryTokens.reduce(
          (acc, token) => acc + (haystack.includes(token) ? 1 : 0),
          0
        );
        if (lexicalHits === 0) {
          return { item, score: 0 };
        }
        const titleHits = queryTokens.reduce(
          (acc, token) => acc + (item.title.toLowerCase().includes(token) ? 1 : 0),
          0
        );
        const score = lexicalHits + titleHits * 0.5 + (item.isPinned ? 0.25 : 0);
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);

    return this.buildLocalResponse<EnterpriseHybridSearchResponse>(
      {
        query: request.query.trim(),
        scope: request.scope,
        embeddingDimensions: ENTERPRISE_EMBEDDING_DIMENSIONS,
        usedSemanticFallback: false,
        items: scored,
        totalCount: scored.length,
      },
      startMs,
      requestId
    );
  }
}

/**
 * Crea una nuova istanza configurabile di `EnterpriseFavoritesClient`.
 */
export function createEnterpriseFavoritesClient(
  options?: BaseBffClientOptions
): EnterpriseFavoritesClient {
  return new EnterpriseFavoritesClient(options);
}

export const enterpriseFavoritesClient = new EnterpriseFavoritesClient();
