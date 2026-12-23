/**
 * src/logic/scientific-sources-matcher.ts
 * Motore di matching semantico e tassonomico per l'estrazione di evidenze scientifiche peer-reviewed
 * dal database delle 322 fonti (scientificSources) in base ai parametri individuali dell'atleta/paziente.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee.
 * - Regola 02: Single responsibility, costanti in MAIUSCOLO e commenti chiari.
 * - Regola R1: Strict TypeScript, zero any.
 */

import { scientificSources } from '../data/sources';
import type { ScientificEvidenceCard } from '../types/program';
import type { ScientificSource } from '../types/rag';

const MAX_MATCHED_SOURCES = 6;
const MIN_FALLBACK_SOURCES = 3;
const SCORE_PATIENT_TYPE_MATCH = 2;
const SCORE_INJURY_MATCH = 6;
const SCORE_SPORT_MATCH = 4;
const SCORE_GOAL_MATCH = 4;
const SCORE_LEVEL_MATCH = 2;
const DEFAULT_ABSTRACT_FALLBACK =
  'Evidenza scientifica accreditata sui meccanismi di adattamento neuromuscolare e dosaggio del carico.';

const FALLBACK_SOURCE_IDS: readonly string[] = Object.freeze([
  'sci_sprint_morin_2011',
  'sci_physiol_schoenfeld_2016',
  'sci_vbt_gonzalez_2017',
]);

const LEVEL_KEYWORDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  principiante: ['principiant', 'beginner', 'novice', 'untrained', 'sedentar'],
  beginner: ['principiant', 'beginner', 'novice', 'untrained', 'sedentar'],
  intermedio: ['intermedi', 'intermediate', 'trained', 'amateur', 'recreational'],
  intermediate: ['intermedi', 'intermediate', 'trained', 'amateur', 'recreational'],
  avanzato: ['avanzat', 'advanced', 'elite', 'élite', 'professional', 'competitive', 'well-trained'],
  advanced: ['avanzat', 'advanced', 'elite', 'élite', 'professional', 'competitive', 'well-trained'],
  elite: ['avanzat', 'advanced', 'elite', 'élite', 'professional', 'competitive', 'well-trained'],
});

export interface MatchSourcesParams {
  isClinical: boolean;
  sport: string;
  goal: string;
  level: string;
  injuries?: string[];
}

/**
 * Converte un record `ScientificSource` nella card `ScientificEvidenceCard` esposta dalla periodizzazione.
 *
 * @param source - Fonte scientifica peer-reviewed dal catalogo
 * @returns Card evidenza scientifica normalizzata
 */
function toEvidenceCard(source: ScientificSource): ScientificEvidenceCard {
  return {
    id: source.id,
    category: source.area,
    title: source.title,
    authors: source.authors,
    journal: source.journal,
    year: source.year,
    takeaway: source.abstract || DEFAULT_ABSTRACT_FALLBACK,
    url: source.url,
  };
}

/**
 * Risolve le parole chiave semantiche associate al livello prestativo dichiarato.
 *
 * @param levelLower - Livello atleta normalizzato in minuscolo
 * @returns Elenco di radici lessicali per il matching sul livello
 */
function resolveLevelKeywords(levelLower: string): readonly string[] {
  if (!levelLower) {
    return [];
  }
  for (const [key, keywords] of Object.entries(LEVEL_KEYWORDS)) {
    if (levelLower.includes(key)) {
      return keywords;
    }
  }
  return [levelLower];
}

/**
 * Seleziona e ordina deterministicamente per punteggio di pertinenza le pubblicazioni scientifiche
 * per l'atleta/paziente, valutando sport, obiettivo, livello prestativo e patologie cliniche.
 *
 * @param params - Parametri di profilazione dell'atleta/paziente
 * @returns Array fino a 6 card scientifiche con metadati, takeaway applicativo e link PubMed
 */
export function selectMatchingScientificSources(params: MatchSourcesParams): ScientificEvidenceCard[] {
  const sportLower = (params.sport || '').trim().toLowerCase();
  const goalLower = (params.goal || '').trim().toLowerCase();
  const levelLower = (params.level || '').trim().toLowerCase();
  const levelKeywords = resolveLevelKeywords(levelLower);
  const currentType = params.isClinical ? 'Clinico' : 'Atleta';
  const injuries = (params.injuries || []).filter((inj) => inj.trim().length > 0);

  const scored: Array<{ readonly source: ScientificSource; readonly score: number }> = [];

  for (const source of scientificSources) {
    const rules = source.rules;
    let isEligible = true;
    let score = 0;

    if (rules) {
      // 1. Filtro e punteggio Tipo Soggetto
      if (rules.patientTypes && rules.patientTypes.length > 0) {
        if (!rules.patientTypes.includes(currentType)) {
          isEligible = false;
        } else {
          score += SCORE_PATIENT_TYPE_MATCH;
        }
      }

      // 2. Filtro e punteggio Sport (con guardia su sport vuoto per evitare .includes('') sempre true)
      if (isEligible && rules.sports && rules.sports.length > 0) {
        if (sportLower.length > 0) {
          const matchesSport = rules.sports.some((s) => {
            const sLower = s.trim().toLowerCase();
            if (!sLower) return false;
            return (
              sportLower.includes(sLower) ||
              sLower.includes(sportLower) ||
              (sportLower.includes('powerlifting') && sLower.includes('sollevamento')) ||
              (sportLower.includes('corsa') && sLower.includes('atletica'))
            );
          });
          if (matchesSport) {
            score += SCORE_SPORT_MATCH;
          } else if (!sportLower.includes('generale')) {
            isEligible = false;
          }
        }
      }

      // 3. Filtro e punteggio Obiettivo (con guardia su goal vuoto)
      if (isEligible && rules.goals && rules.goals.length > 0) {
        if (goalLower.length > 0) {
          const matchesGoal = rules.goals.some((g) => {
            const gLower = g.trim().toLowerCase();
            if (!gLower) return false;
            return (
              goalLower.includes(gLower) ||
              gLower.includes(goalLower) ||
              (goalLower.includes('forza') && gLower.includes('strength')) ||
              (goalLower.includes('ipertrofia') && gLower.includes('hypertrophy')) ||
              (goalLower.includes('potenza') && gLower.includes('power'))
            );
          });
          if (matchesGoal) {
            score += SCORE_GOAL_MATCH;
          } else {
            isEligible = false;
          }
        }
      }

      // 4. Filtro e punteggio Patologie Cliniche (se attive)
      if (isEligible && rules.injuries && rules.injuries.length > 0) {
        const matchedInjuriesCount = injuries.filter((inj) => rules.injuries?.includes(inj)).length;
        if (matchedInjuriesCount === 0) {
          isEligible = false;
        } else {
          score += SCORE_INJURY_MATCH * matchedInjuriesCount;
        }
      }
    }

    if (!isEligible) {
      continue;
    }

    // 5. Punteggio Livello Prestativo (regola opzionale `levels` o testo titolo/abstract)
    if (levelKeywords.length > 0) {
      const ruleLevels = (rules as { readonly levels?: readonly string[] } | undefined)?.levels;
      const matchesRuleLevel =
        Array.isArray(ruleLevels) &&
        ruleLevels.some((lvl) => {
          const lvlLower = lvl.trim().toLowerCase();
          return lvlLower.length > 0 && levelKeywords.some((kw) => lvlLower.includes(kw));
        });
      const sourceTextLower = `${source.title} ${source.abstract}`.toLowerCase();
      const matchesTextLevel = levelKeywords.some((kw) => sourceTextLower.includes(kw));
      if (matchesRuleLevel || matchesTextLevel) {
        score += SCORE_LEVEL_MATCH;
      }
    }

    scored.push({ source, score });
  }

  scored.sort((a, b) => b.score - a.score);
  const matched: ScientificEvidenceCard[] = scored
    .slice(0, MAX_MATCHED_SOURCES)
    .map((entry) => toEvidenceCard(entry.source));

  // Se non sono state trovate abbastanza fonti specifiche, inserisci fonti cardine verificate
  if (matched.length < MIN_FALLBACK_SOURCES) {
    for (const fbId of FALLBACK_SOURCE_IDS) {
      if (matched.length >= MAX_MATCHED_SOURCES) break;
      const found = scientificSources.find((s) => s.id === fbId);
      if (found && !matched.some((m) => m.id === found.id)) {
        matched.push(toEvidenceCard(found));
      }
    }
  }

  return matched;
}
