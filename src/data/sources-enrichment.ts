/**
 * src/data/sources-enrichment.ts
 * Scopo: Motore deterministico di arricchimento runtime delle fonti scientifiche
 *        (estrazione PMID, derivazione livello Oxford CEBM, verifica Open Access,
 *        costruzione URL DOI senza codici inventati, classificazione distretti muscolari
 *        e categoria di allenamento).
 * Usato da: src/data/sources.ts (mappatura catalogo 322 studi e re-export pubblico).
 * Dipende da: src/types/rag.ts, src/types/sources.ts.
 */

import type { ScientificSource } from '../types/rag';
import type {
  CebmEvidenceLevel,
  ScientificSourceRecord,
  SourceAccessTier,
} from '../types/sources';

const PUBMED_URL_PMID_PATTERN = /(?:pubmed\.ncbi\.nlm\.nih\.gov\/|ncbi\.nlm\.nih\.gov\/pubmed\/)(\d+)/i;
const DOI_PREFIX_PATTERN = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i;
const OPEN_ACCESS_URL_PATTERN =
  /(?:ncbi\.nlm\.nih\.gov\/pmc\/articles\/|europepmc\.org|plos\.org|frontiersin\.org|mdpi\.com|peerj\.com)/i;

interface MuscleTargetRule {
  readonly target: string;
  readonly keywords: readonly string[];
}

interface TrainingCategoryRule {
  readonly category: string;
  readonly keywords: readonly string[];
}

const DEFAULT_MUSCLE_TARGET = 'Full Body / Sistemico';
const DEFAULT_TRAINING_CATEGORY = 'Biomeccanica & Tecnica';

export const MUSCLE_TARGET_RULES: readonly MuscleTargetRule[] = Object.freeze([
  {
    target: 'Quadricipiti',
    keywords: ['quadricep', 'quadricipit', 'vmo', 'vastus', 'squat', 'leg extension', 'knee extensor', 'patellar', 'rotul'],
  },
  {
    target: 'Ischiocrurali (Hamstrings)',
    keywords: ['hamstring', 'ischiocrural', 'nordic', 'biceps femoris', 'bicipite femorale', 'semitendin'],
  },
  {
    target: 'Glutei',
    keywords: ['glute', 'hip thrust', 'hip extension', 'estensione anca', 'pelvic'],
  },
  {
    target: "Polpacci / Tendine d'Achille",
    keywords: ['achilles', 'achille', 'calf', 'polpacc', 'soleus', 'soleo', 'gastrocnem', 'ankle plantar'],
  },
  {
    target: 'Core / Lombare',
    keywords: ['core', 'lumbar', 'lombare', 'spine', 'rachide', 'low back', 'lombalgia', 'trunk', 'tronco'],
  },
  {
    target: 'Spalla / Cuffia dei Rotatori',
    keywords: ['shoulder', 'spalla', 'rotator cuff', 'cuffia', 'scapola', 'overhead', 'deltoid'],
  },
  {
    target: 'Pettorali',
    keywords: ['pectoral', 'pettor', 'bench press', 'panca', 'chest'],
  },
  {
    target: 'Dorsali',
    keywords: ['latissimus', 'dorsal', 'pull-up', 'row', 'rematore', 'trazioni', 'upper back'],
  },
  {
    target: 'Adduttori / Inguine',
    keywords: ['adductor', 'adduttor', 'groin', 'inguin', 'pubalgia', 'copenhagen'],
  },
  {
    target: 'Ginocchio / LCA',
    keywords: ['acl', 'lca', 'knee', 'ginocchio', 'menisc', 'valgus', 'valgo', 'hop test'],
  },
  {
    target: 'Caviglia',
    keywords: ['ankle', 'caviglia', 'instability', 'distorsion'],
  },
  {
    target: 'Sistema Nervoso / Sistemico',
    keywords: ['hrv', 'autonomic', 'cns', 'neural', 'neuromuscol', 'fatigue', 'fatica', 'sleep', 'sonno', 'vo2', 'lactate', 'lattato'],
  },
]);

export const TRAINING_CATEGORY_RULES: readonly TrainingCategoryRule[] = Object.freeze([
  {
    category: 'VBT & Profilo F-V',
    keywords: ['velocity', 'velocita', 'vbt', 'force-velocity', 'forza-velocita', 'encoder', 'mvt', 'pmax', 'barbell'],
  },
  {
    category: 'Velocità & Sprint',
    keywords: ['sprint', 'acceleration', 'accelerazione', 'plyometric', 'pliometr', 'agility', 'cod', 'change of direction'],
  },
  {
    category: 'Forza & Potenza',
    keywords: ['strength', 'forza', 'power', 'potenza', '1rm', 'pap', 'eccentric', 'eccentric', 'rfd'],
  },
  {
    category: 'Ipertrofia',
    keywords: ['hypertrophy', 'ipertrofia', 'muscle volume', 'volume muscolare', 'cross-sectional area'],
  },
  {
    category: 'Riabilitazione & RTP',
    keywords: ['rehab', 'riabilitaz', 'return to play', 'rtp', 'post-op', 'clinico', 'reconstruct'],
  },
  {
    category: 'Prevenzione Infortuni',
    keywords: ['prevention', 'prevenzione', 'injury', 'infortun', 'acwr', 'load management', 'screening'],
  },
  {
    category: 'Endurance & Metabolico',
    keywords: ['endurance', 'resistenza', 'aerobic', 'vo2max', 'hiit', 'threshold', 'soglia', 'lattato', 'running'],
  },
  {
    category: 'Nutrizione & Recupero',
    keywords: ['nutrition', 'nutrizione', 'protein', 'creatine', 'creatina', 'carbohydrate', 'hydration', 'recovery', 'recupero'],
  },
  {
    category: 'Psicologia & Motor Learning',
    keywords: ['psychology', 'psicologia', 'cognitive', 'focus', 'motivation', 'motivazione', 'feedback', 'motor learning'],
  },
]);

export const GOLD_OPEN_ACCESS_JOURNALS: ReadonlySet<string> = new Set<string>([
  'bmj',
  'bmj (clinical research ed.)',
  'frontiers in physiology',
  'frontiers in psychology',
  'frontiers in sports and active living',
  'international journal of environmental research and public health',
  'international journal of sports physical therapy',
  'journal of athletic training',
  'journal of cachexia, sarcopenia and muscle',
  'journal of sports science & medicine',
  'journal of the international society of sports nutrition',
  'peerj',
  'plos one',
  'sports medicine - open',
]);

/**
 * Estrae deterministicamente l'identificativo numerico PMID da un URL PubMed ufficiale.
 *
 * @param url - URL bibliografico della pubblicazione
 * @returns Stringa numerica PMID se rilevata nell'URL PubMed, altrimenti undefined
 */
export function extractPmidFromUrl(url: string): string | undefined {
  if (!url || typeof url !== 'string') {
    return undefined;
  }
  const match = PUBMED_URL_PMID_PATTERN.exec(url.trim());
  return match?.[1] ? match[1] : undefined;
}

/**
 * Deriva il livello di evidenza Oxford CEBM dalla tipologia metodologica dello studio.
 * Supporta etichette sia in lingua inglese sia in lingua italiana senza confusione con i livelli commerciali.
 *
 * @param studyType - Classificazione metodologica dello studio
 * @returns Livello CEBM strutturato ('1a' | '1b' | '2a' | '2b' | '3a' | '3b' | '4' | '5')
 */
export function deriveCebmLevel(studyType?: string): CebmEvidenceLevel {
  if (!studyType || typeof studyType !== 'string') {
    return '5';
  }
  const normalized = studyType.trim().toLowerCase();
  if (!normalized) {
    return '5';
  }

  if (
    normalized.includes('systematic review of cohort') ||
    normalized.includes('cohort review') ||
    normalized.includes('revisione di coorte')
  ) {
    return '2a';
  }

  if (normalized.includes('systematic review of case-control')) {
    return '3a';
  }

  if (
    normalized.includes('meta-analysis') ||
    normalized.includes('meta-analisi') ||
    normalized.includes('metanalisi') ||
    normalized.includes('systematic review') ||
    normalized.includes('revisione sistematica') ||
    normalized.includes('consensus') ||
    normalized.includes('guideline') ||
    normalized.includes('linee guida') ||
    normalized.includes('position stand')
  ) {
    return '1a';
  }

  if (
    normalized === 'rct' ||
    normalized.includes('randomized') ||
    normalized.includes('randomised') ||
    normalized.includes('randomizzato')
  ) {
    return '1b';
  }

  if (
    normalized.includes('cohort') ||
    normalized.includes('coorte') ||
    normalized.includes('longitudinal') ||
    normalized.includes('prospective') ||
    normalized.includes('controlled')
  ) {
    return '2b';
  }

  if (
    normalized.includes('case-control') ||
    normalized.includes('caso-controllo') ||
    normalized.includes('cross-sectional') ||
    normalized.includes('trasversale')
  ) {
    return '3b';
  }

  if (
    normalized.includes('case series') ||
    normalized.includes('case report') ||
    normalized.includes('serie di casi')
  ) {
    return '4';
  }

  return '5';
}

/**
 * Determina se una pubblicazione appartiene a una rivista Gold/Diamond Open Access
 * o a un archivio ad accesso aperto verificato.
 *
 * @param journal - Nome della rivista scientifica
 * @param url - URL della pubblicazione
 * @returns true se la fonte è Open Access verificata, false altrimenti
 */
export function isOpenAccessPublication(journal: string, url: string): boolean {
  const normalizedJournal = (journal || '').trim().toLowerCase();
  if (GOLD_OPEN_ACCESS_JOURNALS.has(normalizedJournal)) {
    return true;
  }
  if (url && OPEN_ACCESS_URL_PATTERN.test(url)) {
    return true;
  }
  return false;
}

/**
 * Costruisce un URL DOI canonico a partire da un identificativo DOI già verificato,
 * senza mai inventare o sintetizzare codici DOI mancanti.
 *
 * @param doi - Identificativo DOI o URL `doi.org` opzionale
 * @returns URL `https://doi.org/...` oppure `undefined` se il DOI non è presente
 */
export function buildDoiUrl(doi?: string): string | undefined {
  if (!doi || typeof doi !== 'string') {
    return undefined;
  }
  const cleaned = doi.trim().replace(DOI_PREFIX_PATTERN, '').trim();
  if (!cleaned) {
    return undefined;
  }
  return `https://doi.org/${cleaned}`;
}

/**
 * Deriva deterministicamente i distretti muscolari e/o articolari target dello studio
 * da titolo, abstract, area e regole clinico-sportive.
 *
 * @param source - Record della fonte scientifica
 * @returns Elenco immutabile di target muscolari o articolari
 */
export function deriveMuscleTargets(source: ScientificSourceRecord): readonly string[] {
  const injuriesText = source.rules?.injuries ? source.rules.injuries.join(' ') : '';
  const goalsText = source.rules?.goals ? source.rules.goals.join(' ') : '';
  const haystack = `${source.title} ${source.abstract} ${source.area} ${injuriesText} ${goalsText}`.toLowerCase();

  const matched: string[] = [];
  for (const rule of MUSCLE_TARGET_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(rule.target);
    }
  }

  return matched.length > 0 ? Object.freeze(matched) : Object.freeze([DEFAULT_MUSCLE_TARGET]);
}

/**
 * Deriva deterministicamente la categoria di allenamento principale dallo studio.
 *
 * @param source - Record della fonte scientifica
 * @returns Categoria canonica di allenamento o riabilitazione
 */
export function deriveTrainingCategory(source: ScientificSourceRecord): string {
  const goalsText = source.rules?.goals ? source.rules.goals.join(' ') : '';
  const haystack = `${goalsText} ${source.area} ${source.title}`.toLowerCase();

  for (const rule of TRAINING_CATEGORY_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.category;
    }
  }

  return DEFAULT_TRAINING_CATEGORY;
}

/**
 * Arricchisce in modo deterministico un record `ScientificSourceRecord` con PMID, livello CEBM,
 * stato Open Access, `muscleTargets` e `trainingCategory` senza mai inventare codici DOI fittizi.
 *
 * @param source - Record grezzo della pubblicazione scientifica
 * @returns Record unificato arricchito e retrocompatibile con `ScientificSource`
 */
export function enrichScientificSource(source: ScientificSource): ScientificSourceRecord {
  const extractedPmid = source.pmid ?? extractPmidFromUrl(source.url);
  const openAccess = source.isOpenAccess ?? isOpenAccessPublication(source.journal, source.url);
  const accessTier: SourceAccessTier =
    source.accessTier ?? (openAccess ? 'open_access' : 'premium_synthesis');
  const cebmLevel: CebmEvidenceLevel = source.cebmLevel ?? deriveCebmLevel(source.studyType);
  const verifiedDoi = source.doi && source.doi.trim().length > 0 ? source.doi.trim() : undefined;
  const muscleTargets =
    source.muscleTargets && source.muscleTargets.length > 0
      ? source.muscleTargets
      : deriveMuscleTargets(source);
  const trainingCategory =
    source.trainingCategory && source.trainingCategory.trim().length > 0
      ? source.trainingCategory.trim()
      : deriveTrainingCategory(source);

  const enriched: ScientificSourceRecord = {
    ...source,
    isOpenAccess: openAccess,
    accessTier,
    cebmLevel,
    muscleTargets,
    trainingCategory,
  };

  if (extractedPmid !== undefined) {
    enriched.pmid = extractedPmid;
  }
  if (verifiedDoi !== undefined) {
    enriched.doi = verifiedDoi;
  }

  return enriched;
}
