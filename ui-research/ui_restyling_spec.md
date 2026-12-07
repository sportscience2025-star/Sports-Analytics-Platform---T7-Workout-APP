# UI/UX Restyling Specification — T7 Workout Platform (Dark-First Design System)

**Data:** 2026-12-07
**Stato:** Fase 1 Dossier (Audit Repository + Benchmark Research)
**Direzione Artistica:**
- **Linear** (superfici dark-first, 4 livelli di profondità con bordi sottili 1px, gerarchia neutra a 3 livelli, disciplina tipografica senza rumore visivo).
- **WHOOP** (semantica cromatica rigorosa: nessun colore decorativo, accenti riservati a soglie/stati/alert prestazionali; KPI grandi in `tabular-nums` con micro-etichette uppercase).
- **Enode Pro / GymAware 2.0 / TrainingPeaks / Intervals.icu** (pattern VBT ad alta leggibilità su sfondo scuro, scansionabilità tabelle di periodizzazione e grafici di potenza calibrati).

---

## 0. Audit Tecnico del Repository Attuale

| Aspetto | Stato Rilevato (`As-Is`) | Impatto sul Restyling |
| :--- | :--- | :--- |
| **Architettura CSS** | CSS globale puro [`css/style.css`](../css/style.css) (5.679 righe) + stili inline in React (`.tsx`) + token parziali in `src/components/common/ui-state-utils.ts` | Introdurre token `:root` e classi semantiche pulite in `css/style.css` (inclusi `@container` query e `focus-visible`) riducendo gli stili inline hardcoded nei componenti critici |
| **Libreria Grafici** | `chart.js` (`^4.4.2`) in [`src/features/analysis/VbtCharts.tsx`](../src/features/analysis/VbtCharts.tsx) | Aggiornare solo palette, griglia, assi, legenda e tooltip in `VbtCharts.tsx` lasciando intatti calcoli OLS, 1RM, Pmax e dataset |
| **Avvio Locale** | `npm run dev` (`vite`, `http://127.0.0.1:5173/`) | Usato per verifica browser su `1440x900`, `1024x768`, `390x844` |
| **Card Allenamento** | [`src/components/wizard/WorkoutWizardView.tsx`](../src/components/wizard/WorkoutWizardView.tsx) (`repeat(6, 1fr)` senza `min-width: 0` né `@container`) | Causa overflow orizzontale di `CARICO` fuori dal bordo destro e wrapping di `REPS 8-10` |
| **Catalogo Esercizi** | [`src/features/catalog/ExerciseCard.tsx`](../src/features/catalog/ExerciseCard.tsx) + [`src/features/catalog/CatalogView.tsx`](../src/features/catalog/CatalogView.tsx) | "Pill soup" (4-6 badge per card) + wrapper banner esterno che disallinea le card adiacenti |
| **Tabelle di Periodizzazione** | [`src/components/wizard/ProgramTimelineTable.tsx`](../src/components/wizard/ProgramTimelineTable.tsx) | Colonna `FOCUS METODOLOGICO` tagliata a destra; `60% - 70% 1RM` e `RPE <= 7.5` spezzati su 2 righe |

---

## 1. Tabella Design Token (Dark-First, Linear + WHOOP)

### 1.1 Superfici e Bordi (4 Livelli Linear-Inspired, Neutral Warm/Cool-Balanced Slate)

| Token CSS | Valore HEX / RGBA | Ruolo Strutturale |
| :--- | :--- | :--- |
| `--t7-bg-canvas` (`--bg-body`) | `#090B0E` | Canvas principale applicazione (quasi-nero non puro per evitare halation OLED) |
| `--t7-bg-surface-1` (`--bg-surface`) | `#11141A` | Superficie primaria card, sidebar, header, tabelle |
| `--t7-bg-surface-2` (`--bg-surface-hover`) | `#171B23` | Superficie secondaria: box metrici interni, stati hover, righe alternate |
| `--t7-bg-surface-3` (`--bg-elevated`) | `#1E2430` | Superficie elevata: popover, dropdown, tooltip, modali |
| `--t7-border-subtle` (`--border`) | `rgba(255, 255, 255, 0.08)` | Bordo hairline 1px standard per card e divisori |
| `--t7-border-default` | `rgba(255, 255, 255, 0.12)` | Bordo controlli interattivi, input, header tabelle |
| `--t7-border-strong` | `rgba(255, 255, 255, 0.20)` | Bordo su hover attivo / separatori ad alta priorità |

### 1.2 Gerarchia Tipografica Neutra (3 Livelli, WCAG AA >= 4.5:1)

| Token CSS | Valore HEX | Contrasto su `#11141A` | Uso |
| :--- | :--- | :--- | :--- |
| `--t7-text-primary` (`--text-primary`) | `#F3F5F7` | ~16.8:1 (AAA) | Titoli, valori KPI, nomi esercizi, dati principali |
| `--t7-text-secondary` (`--text-secondary`) | `#A3ADBD` | ~7.9:1 (AAA) | Descrizioni, sottotitoli, note metodologiche, assi |
| `--t7-text-muted` (`--text-muted`) | `#7A8599` | ~4.7:1 (AA) | Micro-etichette uppercase (`SERIE`, `REPS`, `REST`), separatori `·` |

*(Nota: sostituito l'attuale `#64748b` su `#0b1120` che scendeva sotto 4.5:1 su testi piccoli.)*

### 1.3 Palette Semantica & Interazione (WHOOP-Style: zero decorazione, solo stato/azione)

| Token CSS | Valore HEX / RGBA | Uso Esclusivo |
| :--- | :--- | :--- |
| `--t7-accent-action` (`--primary`) | `#5E6AD2` | Azioni primarie, focus nav attivo, link interattivi (Linear Indigo calibrato) |
| `--t7-accent-action-hover` | `#717CE0` | Hover su CTA primarie |
| `--t7-focus-ring` | `#38BDF8` | Anello `:focus-visible` (`2px solid #38BDF8`, `outline-offset: 2px`) |
| `--t7-status-optimal` (`--success`) | `#16C784` | Stato pronto / recupero ottimale / carico target centrato |
| `--t7-status-caution` (`--warning`) | `#F0B429` | Soglia RPE / attenzione clinica media / MVT |
| `--t7-status-critical` (`--danger`) | `#F04438` | Alert critico / controindicazione alta / errore |
| `--t7-status-info` (`--info`) | `#38BDF8` | Telemetria BLE attiva / riferimento informativo |
| `--t7-status-optimal-bg` | `rgba(22, 199, 132, 0.12)` | Sfondo tintato per badge/alert critici (1 max per card) |
| `--t7-status-caution-bg` | `rgba(240, 180, 41, 0.12)` | Sfondo tintato per banner attenzione clinica |
| `--t7-status-critical-bg` | `rgba(240, 68, 56, 0.12)` | Sfondo tintato per banner errore/controindicazione alta |

### 1.4 Palette Data-Viz Calibrata Dark Mode (Chart.js)

| Ruolo Serie | Colore Attuale (Neon) | Nuovo Token Data-Viz | Contrasto / Gerarchia |
| :--- | :--- | :--- | :--- |
| **Curva Primaria F-V (OLS)** | `#6366f1` | `#6E7BF2` (Indigo calibrato, 2.5px) | Linea portante chiara senza saturazione eccessiva |
| **Dati Sperimentali (Scatter)** | `#06b6d4` | `#38BDF8` con bordo `#090B0E` (1.5px) | Punti nitidi e staccati dalla retta OLS |
| **1RM Stimato (Target)** | `#10b981` | `#16C784` (rombo 7px, bordo `#F3F5F7`) | Punto target prestazionale ad alta visibilità |
| **Soglia MVT (Riferimento)** | `#f59e0b` | `rgba(240, 180, 41, 0.85)` tratteggiata `[6, 4]` | Soglia secondaria non invasiva |
| **Curva di Potenza P(L)** | `#d946ef` (neon magenta) | `#38BDF8` (Cyan tecnico) con fill gradiente `0.22 -> 0.01` | Elimina il neon magenta piatto; coerente con Enode/TrainingPeaks |
| **Vertice Pmax** | `#eab308` | `#F0B429` (punto 7px, bordo `#090B0E` 2px) | Evidenziazione immediata picco potenza |
| **Griglia Grafici** | `rgba(255,255,255,0.05)` | `rgba(255, 255, 255, 0.09)` (9%, target 8-12%) | Riferimento spaziale leggibile senza rumore |

---

## 2. Scala Tipografica, Spaziature e Border-Radius

- **Font Stack:**
  - `--t7-font-sans`: `'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif` (body, label, tabelle).
  - `--t7-font-display`: `'Outfit', 'Inter', system-ui, sans-serif` (solo titoli vista e macro-intestazioni).
  - `--t7-font-mono`: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (equazioni OLS, codici tempo).
- **Numeri Tabellari:** `font-variant-numeric: tabular-nums;` obbligatorio su tutte le metriche (`SERIE`, `REPS`, `REST`, `RPE`, `TEMPO`, `CARICO`, `% 1RM`, `m/s`, `W`, `kg`, tabelle e tooltip).
- **Scala Tipografica:**
  - `xs-label` (micro-label uppercase): `0.6875rem` (`11px`), weight `600`, `letter-spacing: 0.06em`, `text-transform: uppercase`, color `--t7-text-muted`.
  - `sm-body` (metadati / note): `0.8125rem` (`13px`), line-height `1.45`.
  - `base-body`: `0.875rem` (`14px`), line-height `1.5`.
  - `card-title`: `1rem` (`16px`), weight `600`, line-height `1.3`.
  - `kpi-value`: `clamp(0.95rem, 2cqi, 1.125rem)` nelle celle card, `1.5rem–2rem` nei KPI principali (`font-weight: 700`, `tabular-nums`, `white-space: nowrap`).
- **Spaziature & Radius:**
  - Scala spaziature: `4px` (`0.25rem`), `8px` (`0.5rem`), `12px` (`0.75rem`), `16px` (`1rem`), `20px` (`1.25rem`), `24px` (`1.5rem`).
  - `--t7-radius-sm`: `6px` (micro-celle metriche, input compatti, badge).
  - `--t7-radius-md`: `10px` (card esercizi, card allenamento, pannelli).
  - `--t7-radius-lg`: `12px` (modali, sezioni container principali).
  - Nessuna ombra pesante sui livelli base: separazione con `1px solid var(--t7-border-subtle)`; ombra leggera solo su popover/modali (`0 12px 32px rgba(0, 0, 0, 0.45)`).

---

## 3. Anatomia e Regole Responsive dei 3 Componenti Strutturali

### 3.1 Card Allenamento (`WorkoutWizardView.tsx` + `css/style.css`)
- **Contenitore Card (`.t7-workout-card`):**
  - `box-sizing: border-box; width: 100%; min-width: 0; container-type: inline-size; container-name: workout-card;`
  - Sfondo `--t7-bg-surface-1`, bordo `1px solid var(--t7-border-subtle)`, padding `1rem`, gap verticale uniforme `0.75rem`.
- **Griglia Parametri (`.t7-workout-metrics-grid`):**
  - Default container (`< 420px`): `grid-template-columns: repeat(2, minmax(0, 1fr));` (o 3 colonne tra `340px` e `479px` via `@container`).
  - `@container workout-card (min-width: 340px)` -> `repeat(3, minmax(0, 1fr))`.
  - `@container workout-card (min-width: 480px)` -> `repeat(6, minmax(0, 1fr))`.
  - Ogni cella `.t7-metric-cell`: `min-width: 0; padding: 0.5rem 0.4rem; background: var(--t7-bg-surface-2); border: 1px solid var(--t7-border-subtle); border-radius: var(--t7-radius-sm); display: flex; flex-direction: column; align-items: center; gap: 0.2rem;`.
  - Etichetta sopra (`SERIE`, `REPS`, `REST`, `RPE`, `TEMPO`, `CARICO`): `font-size: 0.65rem`, uppercase, `--t7-text-muted`.
  - Valore sotto: `font-variant-numeric: tabular-nums; white-space: nowrap; font-size: clamp(0.82rem, 2.5cqi, 0.95rem); font-weight: 700;`.
  - Semantica colore WHOOP: valori metrici neutri (`--t7-text-primary`) tranne `RPE` (tintato `--t7-status-caution` solo se >= 8) e `CARICO` (`--t7-status-optimal` per target intensità).
- **Note Coach (`.t7-coach-note`):**
  - Striscia integrata pulita con bordo sinistro semantico `2px solid var(--t7-status-caution)`, sfondo `var(--t7-bg-surface-2)`, testo `--t7-text-secondary` con label `Note Coach` in `--t7-text-primary`.

### 3.2 Catalogo Esercizi (`ExerciseCard.tsx` + `CatalogView.tsx` + `css/style.css`)
- **Regola Anti-"Pill Soup" (Max 1 Badge Semantico per Card):**
  - **1 solo badge semantico** nell'header card: la **Qualità Neuromuscolare** (`Forza`, `Potenza`, `Ipertrofia`, `Stabilità`, `Resistenza`) oppure uno stato prioritario.
  - **Metadati tipografici neutri** (sotto il titolo / accanto al distretto): `Tipo · Livello · Attrezzatura` renderizzati come stringa tipografica compatta separata da ` · ` in `--t7-text-secondary` (`font-size: 0.78rem`), eliminando 3–4 pillole colorate per card.
  - **Muscoli secondari**: testo/micro-tag monocromatici a basso contrasto (`--t7-bg-surface-2`, `--t7-text-muted`, bordo `var(--t7-border-subtle)`), massimo 2–3 in riga unica compatta.
- **Allineamento Uniforme in Griglia e Slot Alert Integrato:**
  - Eliminare il wrapper `div` esterno in `CatalogView.tsx` che aggiungeva altezza sopra la card: passare `caution` direttamente come prop opzionale a `ExerciseCard`!
  - Dentro `.exercise-card` (`height: 100%; display: flex; flex-direction: column; justify-content: space-between; min-height: 240px;`), riservare uno slot strutturale coerente in testa/fascia dedicata interna (`.t7-card-caution-strip` con bordo card `--t7-status-caution` / `--t7-status-critical`), così tutte le card nella riga condividono la stessa altezza (`align-items: stretch` sulla griglia `.catalog-grid`) e footer allineato in basso.

### 3.3 Tabelle di Periodizzazione (`ProgramTimelineTable.tsx` + `css/style.css`)
- **Wrapper Dedicato & Nessun Troncamento Illeggibile:**
  - Contenitore `.t7-table-scroll-wrap`: `width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--t7-border-subtle); border-radius: var(--t7-radius-sm);`.
  - Tabella `.t7-timeline-table`: `width: 100%; border-collapse: collapse; table-layout: auto;`.
  - Larghezze colonne calibrate:
    - `Settimane`: `white-space: nowrap; min-width: 96px;`
    - `Fase & Obiettivo`: `min-width: 180px;` (wrap pulito)
    - `Volume`: `white-space: nowrap; min-width: 84px;`
    - `Intensita Target`: `white-space: nowrap; min-width: 120px; font-variant-numeric: tabular-nums;` -> impedisce a `60% - 70% 1RM` di spezzarsi!
    - `Cap RPE`: `white-space: nowrap; min-width: 92px; font-variant-numeric: tabular-nums;` -> impedisce a `RPE <= 7.5` di spezzarsi!
    - `Focus Metodologico`: `min-width: 260px; white-space: normal; line-height: 1.45;` -> elimina qualsiasi troncamento illeggibile!
  - Su viewport stretti (`<= 768px`), oltre allo scroll orizzontale controllato nel wrapper dedicato con indicatore visivo pulito (o cardizzazione opzionale, mantenendo intestazioni leggibili), la pagina esterna resta a `scrollWidth <= innerWidth`.

---

## 4. Specifiche Tema Dark per i Grafici (`VbtCharts.tsx`, Chart.js 4.4.2)

- **Canvas & Contenitore:** sfondo `--t7-bg-surface-1` (`#11141A`), bordo `1px solid var(--t7-border-subtle)`, header card con titolo a sinistra e badge formula/Pmax tabellare monocromatico a destra (`font-variant-numeric: tabular-nums`).
- **Griglie (`scales.x.grid` / `scales.y.grid`):** `color: 'rgba(255, 255, 255, 0.09)'`, `tickBorderDash: []`, `border: { color: 'rgba(255, 255, 255, 0.14)' }`.
- **Assi & Ticks:** `color: '#A3ADBD'`, `font: { family: 'Inter, sans-serif', size: 11 }`, `padding: 8`, `autoSkip: true`, `maxTicksLimit: 8` per evitare affollamento su mobile.
- **Legenda:** `position: 'top'`, `align: 'start'`, `labels: { color: '#A3ADBD', usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 14, font: { size: 11, weight: '500' } }`.
- **Tooltip:** `backgroundColor: '#1E2430'`, `titleColor: '#F3F5F7'`, `bodyColor: '#A3ADBD'`, `borderColor: 'rgba(255, 255, 255, 0.14)'`, `borderWidth: 1`, `padding: 10`, `cornerRadius: 8`, `displayColors: true`, font `Inter` con formattazione tabellare numerica.
- **Invarianza Scientifica:** nessuna modifica a `useVbtAnalysis.ts`, `physics-engine.ts`, calcoli `slope`, `intercept`, `oneRM`, `pmax`, `pmaxLoad` o punti sperimentali.
