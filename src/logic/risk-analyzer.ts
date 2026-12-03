/**
 * src/logic/risk-analyzer.ts
 * Motore di Analisi del Rischio Clinico e Classificazione di Sicurezza degli Esercizi.
 *
 * Conforme a:
 * - Regola R1: Zero any, tipizzazione TypeScript strict con interfacce da src/types/clinical.ts.
 * - Regola R2: Interfacce condivise.
 * - Regola 01: Zero emoji spontanee nei log e note.
 * - Costanti in MAIUSCOLO.
 */

import type {
  ClinicalCondition,
  ClinicalCategory,
  ClinicalRiskLevel,
  RiskAnalysisProfile
} from '../types/clinical';
import type { Exercise } from '../types/exercise';
import { clinicalConditions } from '../data/conditions';

// ============================================================================
// COSTANTI DI VALUTAZIONE DEL RISCHIO E SOGLIE
// ============================================================================

export const HIGH_RISK_WEIGHT = 3;
export const MEDIUM_RISK_WEIGHT = 2;
export const LOW_RISK_WEIGHT = 1;

export const COMORBIDITY_THRESHOLD = 2;
export const COMORBIDITY_BONUS_POINTS = 1;
export const DEFAULT_HIGH_THRESHOLD = 4;
export const DEFAULT_MEDIUM_THRESHOLD = 2;

const UNIVERSAL_RULE_PATTERN = 'general';
const MIN_PLURAL_STRIP_LENGTH = 4;
const MIN_PLURAL_APPEND_LENGTH = 2;
const KNEE_CONDITION_ICON = 'knee';
const KNEE_CONDITION_REGEX =
  /\b(knee|ginocchi[a-z]*|rotul[a-z]*|patell[a-z]*|menisc[a-z]*|gonartros[a-z]*|lca|lcp|acl|pcl|crociat[a-z]*|collaterale|condromalacia|itbs|ileotibiale)\b/i;

export const CRITICAL_CATEGORIES: readonly ClinicalCategory[] = [
  'neurologiche',
  'post_chirurgiche',
  'speciali'
] as const;

export const SEMI_CRITICAL_CATEGORIES: readonly ClinicalCategory[] = [
  'sistemiche',
  'reumatologiche'
] as const;

export interface ClassifiedExerciseCollection {
  excluded: Array<Exercise & { reason: string }>;
  adapted: Array<Exercise & { modification: string }>;
  available: Exercise[];
}

/**
 * Normalizza una stringa clinica rimuovendo diacritici, convertendo in minuscolo
 * e sostituendo punteggiatura/trattini con singoli spazi per il matching su confini di parola.
 *
 * @param input - Testo grezzo (nome esercizio, tag o pattern clinico)
 * @returns Stringa normalizzata composta da token alfanumerici separati da spazio singolo
 */
export function normalizeClinicalText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Esegue l'escape di tutti i metacaratteri RegExp da una stringa letterale.
 *
 * @param literal - Token normalizzato da inserire in un'espressione regolare
 * @returns Stringa sicura priva di metacaratteri RegExp non escapati
 */
function escapeRegexLiteral(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Costruisce una RegExp su confini di token/parola per un pattern clinico italiano o inglese.
 * Previene falsi positivi da sottostringa (es. 'row' non matcha 'narrow' o 'throw',
 * 'lanci' non matcha 'bilanciere') preservando la tolleranza singolare/plurale sul token finale
 * (es. 'Pull-up' matcha 'Pull-ups', 'Pogo Jump' matcha 'Pogo Jumps', 'Dips' matcha 'Dip').
 *
 * @param rulePattern - Pattern di esclusione o adattamento clinico
 * @returns Espressione regolare pronta per il test su testo normalizzato, oppure null se vuota
 */
function buildPatternWordBoundaryRegex(rulePattern: string): RegExp | null {
  const normalizedPattern = normalizeClinicalText(rulePattern);
  if (normalizedPattern.length === 0) {
    return null;
  }

  const tokens = normalizedPattern.split(' ');
  const lastIndex = tokens.length - 1;
  const regexTokens = tokens.map((token, idx) => {
    if (idx !== lastIndex) {
      return escapeRegexLiteral(token);
    }

    // Tolleranza plurale inglese (-s) solo sul token terminale, evitando di alterare parole in -ss (es. press)
    if (token.length >= MIN_PLURAL_STRIP_LENGTH && token.endsWith('s') && !token.endsWith('ss')) {
      return `${escapeRegexLiteral(token.slice(0, -1))}s?`;
    }
    if (token.length >= MIN_PLURAL_APPEND_LENGTH && !token.endsWith('s')) {
      return `${escapeRegexLiteral(token)}s?`;
    }
    return escapeRegexLiteral(token);
  });

  return new RegExp(`(?:^|\\s)${regexTokens.join('\\s+')}(?:\\s|$)`);
}

/**
 * Verifica se un testo descrittivo corrisponde a un pattern clinico tramite matching su confini di parola.
 *
 * @param text - Testo bersaglio da verificare
 * @param rulePattern - Pattern clinico di esclusione o adattamento ('General' corrisponde sempre)
 * @returns true se il pattern corrisponde su confini di parola, false altrimenti
 */
export function matchesClinicalText(text: string, rulePattern: string): boolean {
  if (!rulePattern || rulePattern.trim().length === 0) {
    return false;
  }

  const trimmedPattern = rulePattern.trim();
  if (trimmedPattern.toLowerCase() === UNIVERSAL_RULE_PATTERN) {
    return true;
  }

  const patternRegex = buildPatternWordBoundaryRegex(trimmedPattern);
  if (!patternRegex) {
    return false;
  }

  const normalizedCorpus = normalizeClinicalText(text);
  if (normalizedCorpus.length === 0) {
    return false;
  }

  return patternRegex.test(normalizedCorpus);
}

/**
 * Determina se almeno una condizione clinica attiva riguarda il distretto articolare del ginocchio
 * (rotula, legamenti crociati LCA/LCP, menischi, gonartrosi, bandelletta ileotibiale).
 *
 * @param conditions - Elenco delle condizioni cliniche selezionate per il paziente
 * @returns true se e presente almeno una patologia del ginocchio, false altrimenti
 */
export function hasKneeCondition(conditions: readonly ClinicalCondition[]): boolean {
  for (const cond of conditions) {
    if (cond.icon && cond.icon.toLowerCase().trim() === KNEE_CONDITION_ICON) {
      return true;
    }
    const searchable = normalizeClinicalText(`${cond.id} ${cond.name} ${cond.nameEn ?? ''}`);
    if (KNEE_CONDITION_REGEX.test(searchable)) {
      return true;
    }
  }
  return false;
}

/**
 * Confronta un esercizio con un pattern di esclusione/adattamento clinico mediante matching
 * su confini di parola, includendo nome italiano, nome inglese, tipologia, muscolo primario e tag.
 *
 * Razionale clinico (ACSM Guidelines for Exercise Testing and Prescription):
 * l'esclusione deve prevenire falsi negativi bilingui (es. 'Deadlift' su 'Stacco Rumeno')
 * evitando al contempo falsi positivi lessicali che svuoterebbero il catalogo sicuro.
 *
 * @param exercise - Esercizio del catalogo da valutare
 * @param rulePattern - Pattern clinico di esclusione o adattamento
 * @returns true se l'esercizio corrisponde alla regola clinica, false altrimenti
 */
export function matchesExerciseRule(exercise: Exercise, rulePattern: string): boolean {
  if (!rulePattern || rulePattern.trim().length === 0) {
    return false;
  }

  if (rulePattern.trim().toLowerCase() === UNIVERSAL_RULE_PATTERN) {
    return true;
  }

  const searchCorpus = [
    exercise.name,
    exercise.nameEn ?? '',
    exercise.type,
    exercise.primaryMuscle,
    ...(exercise.tags ?? [])
  ].join(' ');

  return matchesClinicalText(searchCorpus, rulePattern);
}

/**
 * Calcola il profilo di rischio clinico pesato, identificando comorbilità
 * e categorie critiche di salute (neurologiche, post-chirurgiche, speciali, sistemiche).
 *
 * Razionale clinico (ACSM Risk Stratification): patologie ad alto rischio o comorbilità
 * nello stesso distretto/sistema innalzano lo score complessivo imponendo supervisione e cap RPE.
 *
 * @param selectedConditions - Lista di ID stringa o oggetti ClinicalCondition attivi
 * @param allConditions - Catalogo completo delle condizioni cliniche di riferimento
 * @returns Profilo RiskAnalysisProfile con score, livello, conteggio patologie e note
 */
export function analyzeRiskProfile(
  selectedConditions: Array<string | ClinicalCondition>,
  allConditions: ClinicalCondition[] = clinicalConditions
): RiskAnalysisProfile {
  if (!Array.isArray(selectedConditions) || selectedConditions.length === 0) {
    return {
      score: 0,
      level: 'low',
      activePathologyCount: 0,
      criticalCategoryPresent: false,
      comorbidityBonusApplied: false,
      notes: []
    };
  }

  // Normalizza gli ID selezionati
  const idSet = new Set<string>();
  for (const item of selectedConditions) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) idSet.add(trimmed);
    } else if (item && typeof item === 'object' && typeof item.id === 'string') {
      const trimmed = item.id.trim();
      if (trimmed.length > 0) idSet.add(trimmed);
    }
  }

  // Risolve le patologie uniche attive
  const activePathologies: ClinicalCondition[] = [];
  const seenIds = new Set<string>();
  for (const cond of allConditions) {
    const normId = cond.id.trim();
    if (idSet.has(normId) && !seenIds.has(normId)) {
      seenIds.add(normId);
      activePathologies.push(cond);
    }
  }

  if (activePathologies.length === 0) {
    return {
      score: 0,
      level: 'low',
      activePathologyCount: 0,
      criticalCategoryPresent: false,
      comorbidityBonusApplied: false,
      notes: []
    };
  }

  let riskScore = 0;
  let hasHighRiskPathology = false;
  let criticalCategoryPresent = false;

  for (const p of activePathologies) {
    const riskLvl = p.riskLevel.toLowerCase().trim();
    let weight = LOW_RISK_WEIGHT;
    if (riskLvl === 'high') {
      weight = HIGH_RISK_WEIGHT;
      hasHighRiskPathology = true;
    } else if (riskLvl === 'medium') {
      weight = MEDIUM_RISK_WEIGHT;
    }
    riskScore += weight;

    const cat = p.category.toLowerCase().trim() as ClinicalCategory;
    if (CRITICAL_CATEGORIES.includes(cat)) {
      criticalCategoryPresent = true;
    } else if (SEMI_CRITICAL_CATEGORIES.includes(cat) && riskLvl !== 'low') {
      criticalCategoryPresent = true;
    }
  }

  // Bonus Comorbilità: +1 score per ogni categoria con 2 o più patologie attive
  const categoryCounts: Record<string, number> = {};
  for (const p of activePathologies) {
    const cat = p.category.toLowerCase().trim();
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  }

  let comorbidityBonusApplied = false;
  for (const cat in categoryCounts) {
    if (categoryCounts[cat] >= COMORBIDITY_THRESHOLD) {
      riskScore += COMORBIDITY_BONUS_POINTS;
      comorbidityBonusApplied = true;
    }
  }

  // Determinazione del livello di rischio complessivo
  let level: ClinicalRiskLevel = 'low';
  if (hasHighRiskPathology || criticalCategoryPresent || riskScore >= DEFAULT_HIGH_THRESHOLD) {
    level = 'high';
  } else if (riskScore >= DEFAULT_MEDIUM_THRESHOLD) {
    level = 'medium';
  } else {
    level = 'low';
  }

  const notes = activePathologies.map(
    (p) => `${p.name}: ${p.description}`
  );

  return {
    score: riskScore,
    level,
    activePathologyCount: activePathologies.length,
    criticalCategoryPresent,
    comorbidityBonusApplied,
    notes
  };
}

/**
 * Classifica l'intero catalogo esercizi in tre bucket disgiunti (excluded, adapted, available)
 * rispetto alle controindicazioni assolute (exclusions) e agli adattamenti biomeccanici (adaptations)
 * di tutte le patologie attive. L'esclusione ha sempre priorita assoluta sull'adattamento.
 *
 * @param exercises - Elenco completo degli esercizi da classificare
 * @param activeConditions - Condizioni cliniche attive del paziente/atleta
 * @returns Collezione tripartita ClassifiedExerciseCollection
 */
export function classifyExercises(
  exercises: Exercise[],
  activeConditions: ClinicalCondition[]
): ClassifiedExerciseCollection {
  const result: ClassifiedExerciseCollection = {
    excluded: [],
    adapted: [],
    available: []
  };

  for (const ex of exercises) {
    let status: 'AVAILABLE' | 'ADAPTED' | 'EXCLUDED' = 'AVAILABLE';
    const exclusionReasons: string[] = [];
    const adaptationNotes: string[] = [];

    for (const cond of activeConditions) {
      if (cond.exclusions && cond.exclusions.some((pattern) => matchesExerciseRule(ex, pattern))) {
        status = 'EXCLUDED';
        exclusionReasons.push(`${cond.name}: Escluso`);
        break;
      }

      if (cond.adaptations) {
        for (const adapt of cond.adaptations) {
          if (matchesExerciseRule(ex, adapt.pattern)) {
            status = 'ADAPTED';
            adaptationNotes.push(`${cond.name}: ${adapt.modification}`);
          }
        }
      }
    }

    if (status === 'EXCLUDED') {
      result.excluded.push({ ...ex, reason: exclusionReasons.join(', ') });
    } else if (status === 'ADAPTED') {
      result.adapted.push({ ...ex, modification: adaptationNotes.join('; ') });
    } else {
      result.available.push(ex);
    }
  }

  return result;
}
