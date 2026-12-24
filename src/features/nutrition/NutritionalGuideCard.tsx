/**
 * src/features/nutrition/NutritionalGuideCard.tsx
 * Schede educative alimentari pre-confezionate (solo porzioni e timing, zero grammature cliniche).
 * Filtrabili per sport e regime alimentare (`DietaryPattern`).
 *
 * Conforme ad Art. 348 c.p., Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 11.
 */

import React, { useState, useMemo } from 'react';
import { CAFFEINE_CURFEW_HOUR_24H, type DietaryPattern } from '../../types/nutrition';

const MIN_TOUCH_TARGET_PX = 44;

export interface EducationalGuideItem {
  readonly id: string;
  readonly title: string;
  readonly sport: string;
  readonly dietaryPattern: DietaryPattern;
  readonly summary: string;
  readonly timingTips: readonly string[];
  readonly portionTips: readonly string[];
}

export const DIETARY_PATTERN_LABELS: Readonly<Record<DietaryPattern, string>> = Object.freeze({
  omnivorous: 'Onnivoro',
  vegetarian: 'Vegetariano',
  vegan: 'Vegano',
  pescatarian: 'Pescetariano',
});

export const EDUCATIONAL_NUTRITIONAL_GUIDES: readonly EducationalGuideItem[] = Object.freeze([
  {
    id: 'guide_omni_team',
    title: 'Equilibrio giornaliero per sport di squadra',
    sport: 'Sport di squadra',
    dietaryPattern: 'omnivorous',
    summary: 'Distribuzione regolare di carboidrati complessi, proteine magre e grassi insaturi intorno agli allenamenti.',
    timingTips: [
      'Pasto ricco di carboidrati facilmente digeribili 2-3 ore prima della seduta.',
      'Spuntino di recupero entro 60 minuti dal termine con carboidrati e fonte proteica.',
      `Evitare caffeina dopo le ore ${CAFFEINE_CURFEW_HOUR_24H}:00 per tutelare la qualità del sonno.`,
    ],
    portionTips: [
      'Piatto pre-allenamento: metà carboidrati amidacei, un quarto proteine magre, un quarto verdure cotte.',
      'Idratazione distribuita durante tutta la giornata con acqua e sali minerali se sudorazione elevata.',
    ],
  },
  {
    id: 'guide_veg_endurance',
    title: 'Recupero energetico vegetariano per resistenza',
    sport: 'Corsa e resistenza',
    dietaryPattern: 'vegetarian',
    summary: 'Strategia educativa con latticini magri, uova, legumi e cereali integrali per sostenere i volumi aerobici.',
    timingTips: [
      'Colazione energetica con fiocchi d’avena, yogurt greco e frutta fresca prima delle uscite lunghe.',
      'Rifornimento idrico costante durante sessioni oltre i 60 minuti.',
    ],
    portionTips: [
      'Abbinare cereali e legumi nei pasti principali per un profilo amminoacidico completo.',
      'Favorire frutta secca oleosa nei giorni di doppio impegno.',
    ],
  },
  {
    id: 'guide_vegan_strength',
    title: 'Supporto vegetale per forza e palestra',
    sport: 'Forza e palestra',
    dietaryPattern: 'vegan',
    summary: 'Guida educativa basata su tofu, tempeh, legumi, semi e cereali per ottimizzare recupero e sazietà.',
    timingTips: [
      'Pasto post-allenamento bilanciato con fonte proteica vegetale completa e carboidrati rapidi.',
      'Frazionare gli apporti proteici su 3-4 momenti principali nella giornata.',
    ],
    portionTips: [
      'Alternare soia, legumi e cereali pseudo-integrali (quinoa, grano saraceno) per varietà nutrizionale.',
      'Controllare regolarmente con il proprio medico eventuali micronutrienti da monitorare (es. B12, ferro).',
    ],
  },
  {
    id: 'guide_pesc_hybrid',
    title: 'Alimentazione pescetariana per atleti ibridi',
    sport: 'Allenamento misto',
    dietaryPattern: 'pescatarian',
    summary: 'Modello mediterraneo ricco di pesce azzurro, legumi, olio extravergine e verdure di stagione.',
    timingTips: [
      'Pranzo leggero ma completo nei giorni con allenamento serale.',
      'Cena con pesce azzurro o bianco accompagnata da contorno vegetale e patate o cereali.',
    ],
    portionTips: [
      'Inserire pesce ricco di omega-3 più volte a settimana secondo abitudini personali.',
      'Preferire frutta intera e semi come spuntino tra lavoro e allenamento.',
    ],
  },
]);

/**
 * Griglia di schede educative alimentari filtrabili per regime e sport.
 */
export const NutritionalGuideCard: React.FC = () => {
  const [selectedPattern, setSelectedPattern] = useState<DietaryPattern | 'all'>('all');
  const [selectedSport, setSelectedSport] = useState<string>('all');

  const sports = useMemo(() => {
    const set = new Set<string>(EDUCATIONAL_NUTRITIONAL_GUIDES.map((g) => g.sport));
    return ['all', ...Array.from(set)];
  }, []);

  const filtered = useMemo(
    () =>
      EDUCATIONAL_NUTRITIONAL_GUIDES.filter((guide) => {
        if (selectedPattern !== 'all' && guide.dietaryPattern !== selectedPattern) return false;
        if (selectedSport !== 'all' && guide.sport !== selectedSport) return false;
        return true;
      }),
    [selectedPattern, selectedSport]
  );

  return (
    <section aria-label="Guide educative alimentari" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div
        role="note"
        style={{
          padding: '0.75rem 1rem',
          borderRadius: '0.6rem',
          background: 'rgba(56, 189, 248, 0.08)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          color: '#cbd5e1',
          fontSize: '0.8rem',
        }}
      >
        Contenuto esclusivamente educativo basato su porzioni e timing giornaliero. La prescrizione di diete grammate personalizzate richiede un professionista sanitario abilitato (Art. 348 c.p.).
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: '#94a3b8' }}>
          <span>Regime</span>
          <select
            value={selectedPattern}
            onChange={(e) => setSelectedPattern(e.target.value as DietaryPattern | 'all')}
            style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.65rem', fontSize: '0.82rem' }}
          >
            <option value="all">Tutti i regimi</option>
            {(Object.keys(DIETARY_PATTERN_LABELS) as DietaryPattern[]).map((pattern) => (
              <option key={pattern} value={pattern}>
                {DIETARY_PATTERN_LABELS[pattern]}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: '#94a3b8' }}>
          <span>Sport</span>
          <select
            value={selectedSport}
            onChange={(e) => setSelectedSport(e.target.value)}
            style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: '#111827', border: '1px solid #334155', color: '#f1f5f9', borderRadius: '0.45rem', padding: '0 0.65rem', fontSize: '0.82rem' }}
          >
            {sports.map((sp) => (
              <option key={sp} value={sp}>
                {sp === 'all' ? 'Tutti gli sport' : sp}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: '1rem' }}>
        {filtered.map((guide) => (
          <article
            key={guide.id}
            style={{
              background: '#111827',
              border: '1px solid #1f293d',
              borderRadius: '0.7rem',
              padding: '1rem 1.1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: '#38bdf8' }}>
                {DIETARY_PATTERN_LABELS[guide.dietaryPattern]}
              </span>
              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{guide.sport}</span>
            </div>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
              {guide.title}
            </h4>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              {guide.summary}
            </p>
            <div>
              <strong style={{ fontSize: '0.76rem', color: '#6ee7b7' }}>Indicazioni di timing</strong>
              <ul style={{ margin: '0.3rem 0 0 0', paddingLeft: '1.1rem', fontSize: '0.79rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                {guide.timingTips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
            <div>
              <strong style={{ fontSize: '0.76rem', color: '#a5b4fc' }}>Orientamento porzioni</strong>
              <ul style={{ margin: '0.3rem 0 0 0', paddingLeft: '1.1rem', fontSize: '0.79rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                {guide.portionTips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
