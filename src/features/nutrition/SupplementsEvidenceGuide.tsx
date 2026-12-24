/**
 * src/features/nutrition/SupplementsEvidenceGuide.tsx
 * Prontuario educativo agli integratori sportivi secondo la tassonomia oggettiva AIS / ISSN (Gruppi A-D).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02, Regola 04 e Regola 11.
 */

import React, { useState, useMemo } from 'react';

export type AisEvidenceGroup = 'A' | 'B' | 'C' | 'D';

export interface SupplementEvidenceEntry {
  readonly id: string;
  readonly name: string;
  readonly group: AisEvidenceGroup;
  readonly category: string;
  readonly summary: string;
  readonly note: string;
}

const MIN_TOUCH_TARGET_PX = 44;

const GROUP_LABELS: Readonly<Record<AisEvidenceGroup, string>> = Object.freeze({
  A: 'Gruppo A · Evidenza solida',
  B: 'Gruppo B · Evidenza emergente',
  C: 'Gruppo C · Evidenza limitata',
  D: 'Gruppo D · Vietati o alto rischio',
});

const GROUP_COLORS: Readonly<Record<AisEvidenceGroup, { bg: string; color: string; border: string }>> =
  Object.freeze({
    A: { bg: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7', border: 'rgba(16, 185, 129, 0.42)' },
    B: { bg: 'rgba(56, 189, 248, 0.16)', color: '#7dd3fc', border: 'rgba(56, 189, 248, 0.42)' },
    C: { bg: 'rgba(245, 158, 11, 0.16)', color: '#fcd34d', border: 'rgba(245, 158, 11, 0.42)' },
    D: { bg: 'rgba(244, 63, 94, 0.16)', color: '#fda4af', border: 'rgba(244, 63, 94, 0.45)' },
  });

export const AIS_SUPPLEMENTS_CATALOG: readonly SupplementEvidenceEntry[] = Object.freeze([
  {
    id: 'sup_creatine',
    name: 'Creatina monoidrato',
    group: 'A',
    category: 'Performance anaerobica',
    summary: 'Supporta scorte di fosfocreatina negli sforzi brevi ad alta intensità e nel lavoro di forza.',
    note: 'Evidenza consolidata da posizioni ufficiali AIS e ISSN in contesti sportivi controllati.',
  },
  {
    id: 'sup_caffeine',
    name: 'Caffeina',
    group: 'A',
    category: 'Ergogenico',
    summary: 'Riduce la percezione di fatica e migliora vigilanza e prestazione aerobica/anaerobica.',
    note: 'Rispettare l’orario limite pomeridiano (ore 16:00) per proteggere la qualità del sonno.',
  },
  {
    id: 'sup_electrolytes',
    name: 'Bevande elettrolitiche e carboidrati',
    group: 'A',
    category: 'Idratazione ed energia',
    summary: 'Facilitano il mantenimento del bilancio idrico e glicemico durante sforzi prolungati.',
    note: 'Utili soprattutto in ambienti caldi o sessioni oltre 60 minuti.',
  },
  {
    id: 'sup_tart_cherry',
    name: 'Succo di amarena (Tart Cherry)',
    group: 'B',
    category: 'Recupero',
    summary: 'Polifenoli studiati per la riduzione dello stress ossidativo e del dolore muscolare tardivo.',
    note: 'Dati promettenti ma dipendenti da protocollo e contesto stagionale.',
  },
  {
    id: 'sup_collagen',
    name: 'Collagene idrolizzato',
    group: 'B',
    category: 'Salute tendinea',
    summary: 'Indagato come supporto nutrizionale complementare ai protocolli di carico tendineo.',
    note: 'Evidenza in evoluzione; valutare con il professionista sanitario.',
  },
  {
    id: 'sup_bcaa_isolated',
    name: 'BCAA isolati (con adeguato apporto proteico)',
    group: 'C',
    category: 'Amminoacidi',
    summary: 'Offrono benefici aggiuntivi trascurabili quando l’apporto proteico alimentare è già adeguato.',
    note: 'Evidenza scientifica limitata rispetto a proteine complete.',
  },
  {
    id: 'sup_d_prohormones',
    name: 'Pro-ormoni, SARMs e stimolanti non dichiarati',
    group: 'D',
    category: 'Rischio antidoping e salute',
    summary: 'Sostanze proibite o associate a elevato rischio di contaminazione WADA.',
    note: 'Evitare categoricamente. Per gli atleti agonisti verificare sempre le certificazioni di lotto.',
  },
]);

/**
 * Guida educativa agli integratori sportivi classificati secondo scala AIS / ISSN (A-D).
 */
export const SupplementsEvidenceGuide: React.FC = () => {
  const [groupFilter, setGroupFilter] = useState<AisEvidenceGroup | 'all'>('all');
  const [query, setQuery] = useState<string>('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return AIS_SUPPLEMENTS_CATALOG.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.category} ${item.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, query]);

  return (
    <section aria-label="Guida scientifica integratori AIS" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cerca integratore o categoria..."
          aria-label="Cerca nel prontuario integratori"
          style={{
            flex: '1 1 220px',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.8rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            background: '#080c16',
            color: '#f1f5f9',
            fontSize: '0.84rem',
            boxSizing: 'border-box',
          }}
        />
        <button
          type="button"
          aria-pressed={groupFilter === 'all'}
          onClick={() => setGroupFilter('all')}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.35rem 0.85rem',
            borderRadius: '999px',
            border: groupFilter === 'all' ? '1px solid #38bdf8' : '1px solid #334155',
            background: groupFilter === 'all' ? 'rgba(56, 189, 248, 0.16)' : '#111827',
            color: '#f1f5f9',
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
            boxSizing: 'border-box',
          }}
        >
          Tutti
        </button>
        {(['A', 'B', 'C', 'D'] as const).map((group) => (
          <button
            key={group}
            type="button"
            aria-pressed={groupFilter === group}
            onClick={() => setGroupFilter(group)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.35rem 0.85rem',
              borderRadius: '999px',
              border: `1px solid ${groupFilter === group ? GROUP_COLORS[group].border : '#334155'}`,
              background: groupFilter === group ? GROUP_COLORS[group].bg : '#111827',
              color: groupFilter === group ? GROUP_COLORS[group].color : '#cbd5e1',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Gruppo {group}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: '0.95rem' }}>
        {filtered.map((item) => {
          const palette = GROUP_COLORS[item.group];
          return (
            <article
              key={item.id}
              style={{
                background: '#111827',
                border: `1px solid ${item.group === 'D' ? palette.border : '#1f293d'}`,
                borderRadius: '0.65rem',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.16rem 0.5rem',
                    borderRadius: '999px',
                    background: palette.bg,
                    color: palette.color,
                    border: `1px solid ${palette.border}`,
                  }}
                >
                  {GROUP_LABELS[item.group]}
                </span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{item.category}</span>
              </div>
              <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#f8fafc' }}>
                {item.name}
              </h4>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                {item.summary}
              </p>
              <span style={{ fontSize: '0.76rem', color: '#94a3b8', fontStyle: 'italic' }}>
                {item.note}
              </span>
            </article>
          );
        })}
      </div>
    </section>
  );
};
