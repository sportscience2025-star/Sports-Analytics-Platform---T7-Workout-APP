/**
 * src/components/layout/navigation-config.tsx
 * Configurazione centralizzata dei moduli canonici della piattaforma, costanti dimensionali responsive,
 * iconografia SVG minimale (zero emoji), mappatura hash URL e helper puri per badge e focus ring (WCAG 2.1).
 * Conforme a Regola 01 (zero emoji, strict TS) e Regola 02 (zero duplicazioni, costanti in MAIUSCOLO).
 */

import React from 'react';
import {
  AppModuleId,
  Athlete,
  AVAILABILITY_CAUTION,
  AVAILABILITY_INJURED,
  AVAILABILITY_REHAB,
  DataSiloPartition,
  TierLevel,
  UserRole
} from '../../types';

export const SIDEBAR_WIDTH_PX = 240;
export const BOTTOM_NAV_HEIGHT_PX = 60;
export const BREAKPOINT_DESKTOP_PX = 1024;
export const DESKTOP_MEDIA_QUERY = `(min-width: ${BREAKPOINT_DESKTOP_PX}px)`;

export const Z_INDEX_NAV = 40;
export const Z_INDEX_BOTTOM_SHEET = 65;
export const Z_INDEX_MODAL = 70;

export const MIN_TOUCH_TARGET_PX = 44;
export const MOBILE_TOUCH_HEIGHT_PX = 48;
export const MOBILE_PRIMARY_TAB_COUNT = 5;
export const MAX_BADGE_COUNT = 99;
export const NAV_ICON_SIZE_PX = 20;
export const LOCK_ICON_SIZE_PX = 14;
export const NAV_BLUR_PX = 20;
export const NAV_TRANSITION_MS = 150;

export const SAFE_AREA_BOTTOM_CSS = 'env(safe-area-inset-bottom, 0px)';
export const NAV_GLASS_BG = 'rgba(17, 20, 26, 0.94)';
export const NAV_SHEET_GLASS_BG = '#1E2430';
export const NAV_BORDER_SUBTLE = 'rgba(255, 255, 255, 0.08)';
export const NAV_ACTIVE_BG = 'rgba(94, 106, 210, 0.16)';
export const NAV_ACTIVE_COLOR = '#F3F5F7';
export const NAV_TEXT_PRIMARY = '#F3F5F7';
export const NAV_TEXT_SECONDARY = '#A3ADBD';
export const NAV_LOCKED_COLOR = '#7A8599';
export const NAV_ALERT_BG = '#F04438';
export const NAV_BADGE_BG = 'rgba(94, 106, 210, 0.22)';
export const NAV_FOCUS_OUTLINE = '2px solid #38BDF8';
export const NAV_FOCUS_SHADOW = '0 0 0 3px rgba(56, 189, 248, 0.35)';

export const OVERFLOW_BUTTON_ID = 't7-bottom-nav-more-btn';
export const OVERFLOW_SHEET_ID = 't7-bottom-nav-more-sheet';

const SVG_VIEWBOX = '0 0 24 24';
const SVG_STROKE_WIDTH = 2;
const HASH_PREFIX_REGEX = /^#/;

export const USER_ROLE_LABELS: Readonly<Record<UserRole, string>> = Object.freeze({
  athlete: 'Atleta',
  head_coach: 'Head Coach',
  sc_coach: 'Preparatore Atletico (S&C)',
  physiotherapist: 'Fisioterapista',
  team_doctor: 'Medico Sociale',
  sports_doctor: 'Medico dello Sport',
  clinical_nutritionist: 'Biologo Nutrizionista',
  dietitian: 'Dietista',
  match_analyst: 'Match Analyst',
  researcher: 'Ricercatore',
  admin: 'Amministratore Club'
});

export const DATA_SILO_LABELS: Readonly<Record<DataSiloPartition, string>> = Object.freeze({
  silo1_consumer: 'Area personale',
  silo1_pro: 'Area preparatore',
  silo2_club_bunker: 'Area club',
  silo3_research: 'Archivio scientifico'
});

export interface CanonicalModuleItem {
  readonly id: AppModuleId;
  readonly label: string;
  readonly shortLabel: string;
  readonly hash: string;
  readonly description: string;
  readonly requiredTier: TierLevel;
  readonly isMobilePrimary: boolean;
  readonly upgradeBenefits: readonly string[];
}

export const CANONICAL_MODULES: readonly CanonicalModuleItem[] = Object.freeze([
  {
    id: 'cockpit',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    hash: '#dashboard',
    description: 'Panoramica giornaliera, carico di lavoro e segnalazioni prioritarie.',
    requiredTier: 'tier1',
    isMobilePrimary: true,
    upgradeBenefits: Object.freeze(['Monitoraggio readiness quotidiano', 'Avvisi prioritari atleti'])
  },
  {
    id: 'catalog',
    label: 'Catalogo Esercizi & Anamnesi',
    shortLabel: 'Catalogo',
    hash: '#catalogo',
    description: 'Archivio tecnico 328 esercizi, varianti biomeccaniche e valutazione 119 condizioni.',
    requiredTier: 'tier1',
    isMobilePrimary: true,
    upgradeBenefits: Object.freeze(['Catalogo completo 328 esercizi', 'Filtro clinico per limitazioni articolari'])
  },
  {
    id: 'programming',
    label: 'Programmazione & Workout',
    shortLabel: 'Workout',
    hash: '#programmazione',
    description: 'Creazione schede personalizzate, progressioni periodizzate e player sessione.',
    requiredTier: 'tier1',
    isMobilePrimary: true,
    upgradeBenefits: Object.freeze(['Wizard periodizzazione guidata', 'Workout Player offline-first'])
  },
  {
    id: 'analysis',
    label: 'Data Analysis',
    shortLabel: 'Data Analysis',
    hash: '#analisi',
    description: 'Telemetria encoder lineare, potenza meccanica, curva forza-velocità e sensori.',
    requiredTier: 'tier1',
    isMobilePrimary: true,
    upgradeBenefits: Object.freeze(['Metriche SI forza, potenza e velocità', 'Storico sessioni VBT'])
  },
  {
    id: 'sources',
    label: 'Fonti scientifiche',
    shortLabel: 'Fonti',
    hash: '#fonti',
    description: 'Archivio scientifico peer-reviewed di 322 fonti, linee guida cliniche e citazioni.',
    requiredTier: 'tier1',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze(['Consultazione 322 fonti peer-reviewed', 'Filtri per livello di evidenza'])
  },
  {
    id: 'rag',
    label: 'Assistente AI',
    shortLabel: 'Assistente AI',
    hash: '#rag',
    description: 'Assistente AI con archivio scientifico riservato e sintesi delle evidenze.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Assistente AI privato su archivio club protetto',
      'Pesatura gerarchica delle evidenze scientifiche',
      'Gestione staff multi-ruolo, sensori universali ed esportazioni avanzate'
    ])
  },
  {
    id: 'favorites',
    label: 'Esercizi preferiti',
    shortLabel: 'Preferiti',
    hash: '#preferiti',
    description: 'Raccolta rapida di esercizi salvati, varianti personalizzate e protocolli rapidi.',
    requiredTier: 'tier1',
    isMobilePrimary: true,
    upgradeBenefits: Object.freeze(['Accesso istantaneo ai preferiti', 'Sincronizzazione esercizi personalizzati'])
  },
  {
    id: 'nutrition',
    label: 'Diario Nutrizione & Stile di Vita',
    shortLabel: 'Nutrizione',
    hash: '#nutrizione',
    description: 'Educazione alimentare, idratazione, timing peri-workout e monitoraggio massa.',
    requiredTier: 'tier1',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze(['Diario alimentare e idratazione', 'Monitoraggio peso corporeo'])
  }
]);

/**
 * Restituisce l'etichetta leggibile in italiano per un ruolo RBAC utente.
 * @param role Codice ruolo RBAC
 * @returns Etichetta localizzata leggibile
 */
export function formatUserRoleLabel(role: UserRole): string {
  return USER_ROLE_LABELS[role] ?? role;
}

/**
 * Restituisce l'etichetta leggibile in italiano per una partizione Data Silo ADR-02.
 * @param silo Codice partizione Silo dati
 * @returns Etichetta descrittiva della partizione
 */
export function formatDataSiloLabel(silo: DataSiloPartition): string {
  return DATA_SILO_LABELS[silo] ?? silo;
}

export const WORKSPACE_SECONDARY_MODULES: readonly CanonicalModuleItem[] = Object.freeze([
  {
    id: 'calendar',
    label: 'Calendario & Stagione',
    shortLabel: 'Calendario',
    hash: '#calendario',
    description: 'Pianificazione settimanale/mensile Match Day, slot atleti e sincronia sessioni.',
    requiredTier: 'tier1',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze(['Calendario Match Day', 'Sincronizzazione diretta Player'])
  },
  {
    id: 'roster',
    label: 'Atleti e cartella clinica',
    shortLabel: 'Atleti',
    hash: '#roster',
    description: 'Gestione squadra, disponibilità atleti e cartella clinica riservata.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Gestione squadra multi-atleta per preparatori e club',
      'Stato di disponibilità e registro infortuni clinico riservato'
    ])
  },
  {
    id: 'inbox',
    label: 'Chat e notifiche',
    shortLabel: 'Chat',
    hash: '#comunicazioni',
    description: 'Approvazioni condivise e messaggistica privata tra atleta e staff.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Chat cifrata 1:1 tra preparatore e atleta',
      'Approvazioni a doppia firma Medico e Preparatore Capo'
    ])
  },
  {
    id: 'readiness',
    label: 'Readiness e rischio infortuni',
    shortLabel: 'Readiness',
    hash: '#readiness',
    description: 'Test attentivo PVT-B, punteggi indipendenti, baseline individuale e modulazione carichi.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Test PVT-B da 3 minuti con precisione al millisecondo e controllo visibilità',
      'Analisi separata su 4 domini e prevenzione rischi su storico squadra'
    ])
  }
]);

/**
 * Ricerca un modulo canonico o secondario per identificativo.
 * @param moduleId Identificativo del modulo applicativo
 * @returns Configurazione del modulo oppure undefined se non presente
 */
export function getCanonicalModuleById(moduleId: AppModuleId): CanonicalModuleItem | undefined {
  return (
    CANONICAL_MODULES.find((mod) => mod.id === moduleId) ??
    WORKSPACE_SECONDARY_MODULES.find((mod) => mod.id === moduleId)
  );
}

/**
 * Mappa un hash URL nel corrispondente AppModuleId canonico supportando sinonimi IT/EN.
 * @param hash Stringa hash letta da window.location.hash
 * @returns Modulo canonico corrispondente (default: 'cockpit')
 */
export function resolveModuleFromHash(hash: string): AppModuleId {
  const cleanHash = hash.split('?')[0].replace(HASH_PREFIX_REGEX, '').toLowerCase().trim();
  switch (cleanHash) {
    case '':
    case 'home':
    case 'cockpit':
    case 'dashboard':
      return 'cockpit';
    case 'catalogo':
    case 'catalog':
      return 'catalog';
    case 'programmazione':
    case 'programming':
    case 'wizard':
    case 'scheda':
    case 'workout':
      return 'programming';
    case 'analisi':
    case 'analysis':
    case 'vbt':
      return 'analysis';
    case 'fonti':
    case 'sources':
    case 'paper':
      return 'sources';
    case 'rag':
    case 'chat':
    case 'ai':
    case 'ai-studio':
    case 'assistente':
      return 'rag';
    case 'preferiti':
    case 'favorites':
    case 'fav':
      return 'favorites';
    case 'nutrizione':
    case 'nutrition':
    case 'diario':
      return 'nutrition';
    case 'calendario':
    case 'calendar':
      return 'calendar';
    case 'roster':
    case 'atleti':
      return 'roster';
    case 'comunicazioni':
    case 'inbox':
      return 'inbox';
    case 'readiness':
      return 'readiness';
    case 'riabilitazione':
    case 'physio':
    case 'physio_rehab':
      return 'physio_rehab';
    case 'ricerca':
    case 'research':
    case 'research_hub':
      return 'research_hub';
    case 'profilo':
    case 'profile':
      return 'profile';
    case 'dispositivi':
    case 'devices':
    case 'hardware':
    case 'sensori':
      return 'devices';
    case 'abbonamenti':
    case 'subscriptions':
    case 'billing':
    case 'store':
      return 'subscriptions';
    default:
      return 'cockpit';
  }
}

/**
 * Formatta un contatore badge applicando il tetto visivo a 99+ per evitare overflow grafici.
 * @param count Valore numerico grezzo del contatore
 * @returns Stringa formattata (`1`..`99` oppure `99+`)
 */
export function formatBadgeCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) {
    return '0';
  }
  const safeCount = Math.floor(count);
  return safeCount > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : String(safeCount);
}

/**
 * Calcola il numero di alert sportivi attivi nel roster selezionato (`caution`, `rehab`, `injured`).
 * @param roster Lista atleti appartenenti al contesto attivo
 * @returns Conteggio atleti non pienamente disponibili
 */
export function computeRosterAlertCount(roster: readonly Athlete[]): number {
  let count = 0;
  for (const athlete of roster) {
    const status = athlete.availabilityStatus;
    if (
      status === AVAILABILITY_CAUTION ||
      status === AVAILABILITY_REHAB ||
      status === AVAILABILITY_INJURED
    ) {
      count += 1;
    }
  }
  return count;
}

/**
 * Restituisce il valore di badge associato a uno specifico modulo canonico.
 * @param moduleId Identificativo del modulo canonico
 * @param alertCount Numero alert clinici/sportivi del roster attivo
 * @param favoritesCount Numero preferiti salvati dall'utente
 * @returns Conteggio numerico da visualizzare sul modulo (0 se assente)
 */
export function getModuleBadgeCount(
  moduleId: AppModuleId,
  alertCount: number,
  favoritesCount: number
): number {
  if (moduleId === 'cockpit') {
    return Math.max(0, Math.floor(alertCount));
  }
  if (moduleId === 'favorites') {
    return Math.max(0, Math.floor(favoritesCount));
  }
  return 0;
}

/**
 * Restituisce gli stili inline di focus accessibile preservando la compatibilita con `:focus-visible`.
 * @param isFocused Indica se il controllo ha focus da tastiera attivo
 * @returns Oggetto stili CSS con outline e boxShadow ad alto contrasto
 */
export function getKeyboardFocusStyle(isFocused: boolean): React.CSSProperties {
  if (!isFocused) {
    return {};
  }
  return {
    outline: NAV_FOCUS_OUTLINE,
    outlineOffset: '2px',
    boxShadow: NAV_FOCUS_SHADOW
  };
}

export interface ModuleNavIconProps {
  readonly moduleId: AppModuleId;
  readonly sizePx?: number;
}

/**
 * Icona SVG geometrica minimale per ciascuno degli 8 moduli canonici (zero emoji).
 * @param props Identificativo del modulo e dimensione opzionale in pixel
 * @returns Elemento SVG vettoriale inline accessibile
 */
export const ModuleNavIcon: React.FC<ModuleNavIconProps> = ({
  moduleId,
  sizePx = NAV_ICON_SIZE_PX
}) => {
  const commonProps = {
    width: sizePx,
    height: sizePx,
    viewBox: SVG_VIEWBOX,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: SVG_STROKE_WIDTH,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const
  };

  switch (moduleId) {
    case 'cockpit':
      return (
        <svg {...commonProps}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case 'catalog':
      return (
        <svg {...commonProps}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
    case 'programming':
      return (
        <svg {...commonProps}>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M9 12h6" />
          <path d="M9 16h6" />
        </svg>
      );
    case 'analysis':
      return (
        <svg {...commonProps}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      );
    case 'sources':
      return (
        <svg {...commonProps}>
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
      );
    case 'rag':
      return (
        <svg {...commonProps}>
          <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.04" />
          <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.04" />
        </svg>
      );
    case 'community':
      return (
        <svg {...commonProps}>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case 'favorites':
      return (
        <svg {...commonProps}>
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...commonProps}>
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'roster':
      return (
        <svg {...commonProps}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'inbox':
      return (
        <svg {...commonProps}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case 'readiness':
      return (
        <svg {...commonProps}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      );
    case 'research_hub':
      return (
        <svg {...commonProps}>
          <path d="M4 19h16" />
          <path d="M7 15v-4" />
          <path d="M12 15V7" />
          <path d="M17 15v-6" />
          <circle cx="12" cy="5" r="1.5" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...commonProps}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case 'devices':
      return (
        <svg {...commonProps}>
          <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5" />
        </svg>
      );
    case 'subscriptions':
      return (
        <svg {...commonProps}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'nutrition':
    default:
      return (
        <svg {...commonProps}>
          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
        </svg>
      );
  }
};

/**
 * Icona SVG lucchetto minimale per segnalare moduli riservati a Tier superiori.
 * @returns Elemento SVG vettoriale inline
 */
export const LockNavIcon: React.FC = () => (
  <svg
    width={LOCK_ICON_SIZE_PX}
    height={LOCK_ICON_SIZE_PX}
    viewBox={SVG_VIEWBOX}
    fill="none"
    stroke="currentColor"
    strokeWidth={SVG_STROKE_WIDTH}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

/**
 * Icona SVG a tre punti orizzontali per il pulsante menu overflow "Altro" su mobile.
 * @returns Elemento SVG vettoriale inline
 */
export const MoreNavIcon: React.FC = () => (
  <svg
    width={NAV_ICON_SIZE_PX}
    height={NAV_ICON_SIZE_PX}
    viewBox={SVG_VIEWBOX}
    fill="none"
    stroke="currentColor"
    strokeWidth={SVG_STROKE_WIDTH}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
    <circle cx="5" cy="12" r="1" />
  </svg>
);
