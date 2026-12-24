/**
 * src/routing/upgradeTargets.ts
 * Scopo: Mappatura dei descrittori dei moduli secondari e delle sub-route protette
 *        per la modale di upgrade del piano (`TierUpgradeModal`).
 * Usato da: src/App.tsx, src/routing/index.ts.
 * Dipende da: src/types/index.ts, src/components/layout/index.ts, src/routing/hashRouter.ts.
 */

import type { AppModuleId } from '../types';
import { CanonicalModuleItem, getCanonicalModuleById } from '../components/layout';
import {
  COMMUNICATIONS_HASH,
  DEVICES_HASH,
  PHYSIO_REHAB_HASH,
  READINESS_HASH,
  RESEARCH_HUB_HASH,
  ROSTER_HASH
} from './hashRouter';

export const SECONDARY_UPGRADE_TARGETS: Readonly<Record<string, CanonicalModuleItem>> = Object.freeze({
  roster: {
    id: 'roster',
    label: 'Atleti e cartella clinica',
    shortLabel: 'Atleti',
    hash: ROSTER_HASH,
    description: 'Gestione squadra, disponibilità atleti e cartella clinica riservata.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Gestione squadra fino a 50 atleti per preparatori (illimitati nel Piano Club)',
      'Cartella clinica riservata GDPR Art. 9 e registro infortuni',
      'Stato di disponibilità e storico per atleta'
    ])
  },
  inbox: {
    id: 'inbox',
    label: 'Chat e notifiche',
    shortLabel: 'Chat',
    hash: COMMUNICATIONS_HASH,
    description: 'Chat privata 1:1 cifrata, approvazioni e comunicazioni di staff.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Chat cifrata 1:1 tra preparatore e atleta con archivio protetto',
      'Workflow di approvazione condivisa e notifiche prioritarie',
      'Canali staff multidisciplinari inclusi nel Piano Club'
    ])
  },
  physio_rehab: {
    id: 'physio_rehab',
    label: 'Riabilitazione fisioterapica VAS e ROM',
    shortLabel: 'Riabilitazione',
    hash: PHYSIO_REHAB_HASH,
    description: 'Monitoraggio dolore VAS, progressione ROM in gradi e protocolli clinici del ginocchio.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Serie longitudinali scala VAS 0-10 pre e post seduta',
      'Confronto ROM articolare in gradi collegato al goniometro',
      'Protocolli clinici riabilitativi ginocchio e progressione RTP'
    ])
  },
  catalog_pro_video: {
    id: 'catalog',
    label: 'Studio Video Pro 1080p & AI Coach',
    shortLabel: 'Video Pro',
    hash: '#catalog-pro-video',
    description: 'Caricamento video 1080p, taglio fotogramma per fotogramma e correzioni AI.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Caricamento e taglio video preciso fino a 1080p Full HD',
      'Analisi tecnica AI ancorata alle 322 fonti scientifiche',
      'Condivisione privata 1:1 con singolo atleta'
    ])
  },
  catalog_elite_4k: {
    id: 'catalog',
    label: 'Suite Video Multi-Camera 4K & FEA',
    shortLabel: 'Video 4K',
    hash: '#catalog-elite-4k',
    description: 'Player multi-camera 4K, mappe di stress muscolare FEA (N/MPa) e archivio protetto.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Riproduzione sincronizzata multi-camera fino a 4K con filigrana di sicurezza',
      'Visualizzatore 3D passivo delle mappe di stress muscolare FEA (N / MPa)',
      'Doppia firma congiunta (Medico e Preparatore Capo) nell’area club protetta'
    ])
  },
  catalog_elite_collab: {
    id: 'catalog',
    label: 'Annotazioni video e gruppi staff',
    shortLabel: 'Staff video',
    hash: '#catalog-elite-collab',
    description: 'Gruppi di lavoro per reparto, caricamento multiplo fino a 30 atleti e annotazioni video.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Gruppi di lavoro club per reparto con condivisione controllata',
      'Caricamento simultaneo fino a 30 atleti con consenso GDPR Art. 9',
      'Annotazioni video non distruttive sincronizzate sulla timeline'
    ])
  },
  programming_anamnestic: {
    id: 'programming',
    label: 'Valutazione Clinica 119 & Macrociclo 4-24 Settimane',
    shortLabel: 'Macrocicli',
    hash: '#programmazione-anamnestica',
    description: 'Valutazione su 119 condizioni cliniche, tutela professionale Art. 348 c.p. ed esportazione in 4 formati.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Valutazione su 119 condizioni cliniche (escluso, adattato, disponibile) con tutela Art. 348 c.p.',
      'Periodizzazione DUP / Blocchi 4-24 settimane con scarico automatico -40%',
      'Esportazione sbloccata in 4 formati: PDF, Excel (.xlsx), Word (.docx) e Note'
    ])
  },
  programming_mdx: {
    id: 'programming',
    label: 'Piano squadra e stagione',
    shortLabel: 'Piano squadra',
    hash: '#microciclo-mdx',
    description: 'Gestione titolari e riserve (60 min), settimane con più gare, clonazione stile e protocolli di rientro.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Modello settimanale per settimane ordinarie e con più gare (soglia 60 min)',
      'Pianificatore stagionale fino a 52 settimane con scarico programmato',
      'Clonazione stile del preparatore e protocolli di rientro in 6 fasi con firma clinica'
    ])
  },
  readiness: {
    id: 'readiness',
    label: 'Readiness e rischio infortuni',
    shortLabel: 'Readiness',
    hash: READINESS_HASH,
    description: 'Test PVT-B, 4 domini indipendenti, controllo baseline individuale e modulazione carichi.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Test attentivo PVT-B da 3 minuti con verifica validità della finestra',
      'Monitoraggio separato su 4 domini e avvisi preventivi di sovraccarico'
    ])
  },
  research_hub: {
    id: 'research_hub',
    label: 'Research Hub',
    shortLabel: 'Ricerca',
    hash: RESEARCH_HUB_HASH,
    description: 'Archivio di ricerca anonimizzato per università e istituti accreditati con consenso GDPR.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Interrogazione di coorti aggregate anonimizzate senza dati personali identificativi',
      'Gestione del consenso esplicito GDPR con revoca immediata e registro accessi',
      'Esportazione CSV ed Excel sbloccata delle serie aggregate'
    ])
  },
  devices: {
    id: 'devices',
    label: 'Hub dispositivi e sensori',
    shortLabel: 'Dispositivi',
    hash: DEVICES_HASH,
    description: 'Connessione sensori Bluetooth, verifica dispositivi T7 e connettori cloud.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Connessione certificata ai wearable proprietari T7 nel Piano Professionista',
      'Connettività universale e import cloud nel Piano Club',
      'Diagnostica telemetrica in tempo reale con frequenza e contatore di sequenza'
    ])
  }
});

/**
 * Risolve il descrittore `CanonicalModuleItem` per la `TierUpgradeModal`,
 * includendo i moduli secondari non elencati in `CANONICAL_MODULES`.
 * @param moduleId Identificativo del modulo bloccato
 * @returns Descrittore per modale upgrade oppure `null`
 */
export function getUpgradeTargetForModule(moduleId: AppModuleId): CanonicalModuleItem | null {
  return getCanonicalModuleById(moduleId) ?? SECONDARY_UPGRADE_TARGETS[moduleId] ?? null;
}
