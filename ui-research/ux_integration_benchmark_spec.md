# Specifiche UX e Integrazione Cross-Modulo (Apple HIG, Material 3, Meta, Linear, WHOOP)

## 1. Obiettivo e Perimetro
Questo documento definisce i riferimenti progettuali e la checklist operativa per migliorare la continuità d'uso, l'ergonomia mobile (`390×844 px`), la navigazione desktop (`1440×900 px`) e gli handoff diretti tra i moduli di **T7 Workout PWA**, prima delle modifiche in `src/`.

Tutti i testi visibili rispettano la Regola 11: italiano corretto con accenti, nessun ID tecnico o gergo interno esposto, denominazione **Dashboard** per la schermata iniziale e aree interattive minime `44×44 px`.

---

## 2. Benchmark Esterni Analizzati

### 2.1 Apple Human Interface Guidelines (HIG)
- **NavigationSplitView & Sidebar Collassabile:** su desktop la navigazione laterale deve consentire la riduzione compatta (`240px ↔ 64px`) con stato persistito in `localStorage`, massimizzando lo spazio utile per grafici biomeccanici, timeline video e tabelle carichi.
- **Continuity & State Preservation:** il cambio tra tab secondari (es. `Scheda Rapida` → `Readiness` → ritorno) non deve azzerare modifiche non salvate né rigenerare bozze predefinite; la cronologia del browser (`history.pushState` / `popstate`) deve permettere di tornare esattamente alla schermata di origine (Dashboard, Calendario o Programmazione).
- **Deep Link URL Coerenti:** i parametri hash (`?workoutId=&title=&from=`, `?paper=`, `?date=`) abilitano passaggi diretti tra moduli senza stato globale volatile.

### 2.2 Google Material 3
- **Single-Row Scrollable Segmented Tabs (`.t7-subtab-rail`):** su viewport compatti (`390 px`), barre con 6–7 tab secondari non devono andare a capo su 4–6 righe consumando ~346 px verticali. Una singola riga scorrevole orizzontalmente (`overflow-x: auto`, `scroll-snap-type: x proximity`, scrollbar nascosta, `min-height: 44px`) preserva l'area di contenuto above-the-fold.
- **Bottom Sheet Vincolati:** il pannello "Altro" della `BottomNav` mobile deve limitare l'altezza (`max-height: 65vh`, `overflow-y: auto`) per mantenere visibile lo sfondo e facilitare la chiusura.
- **Accessibilità Strutturale:** `aria-controls` deve essere valorizzato solo quando il pannello controllato è montato nel DOM; ogni controllo icon-only o troncato deve esporre `title` / `aria-label` completo.
- **Feedback Stato Disabilitato:** i pulsanti disabilitati (es. Invio chat vuota) devono perdere saturazione e contrasto di azione primaria.

### 2.3 Meta, Linear & WHOOP
- **Global Command Palette (`Cmd/Ctrl+K`):** barra di ricerca rapida accessibile da tastiera (`Cmd+K` / `Ctrl+K`) e da un pulsante compatto in header per saltare istantaneamente a moduli consentiti dal piano attivo, atleti/squadra e schede dei 328 esercizi del catalogo.
- **Intestazione Dinamica & Contesto Chiaro:** nelle viste multi-strumento come Data Analisi (`#analisi`), il titolo principale riflette lo strumento attivo anziché un'etichetta generica statica.
- **Contextual 1-Click Handoffs:** ogni vista operativa offre collegamenti diretti verso il passaggio successivo del flusso di lavoro dell'atleta o dello staff:
  1. **Programmazione → Workout Player:** avvio diretto di una sessione pianificata (`workoutId` isolato).
  2. **Calendario → Player / Readiness / Analisi:** filtro agenda al clic sul giorno nel mese, lancio della sessione senza sovrascrivere bozze di `Workout Libero` e instradamento coerente degli eventi `test`.
  3. **Dashboard → Calendario / Readiness / Analisi:** slot giornalieri, alert salute e schede certificate interattivi.
  4. **Roster / Cartella Clinica → Programmazione / Analisi / Calendario / Readiness:** pulsanti rapidi ad azione diretta con propagazione del contesto atleta.
  5. **Readiness → Programmazione / Cartella Clinica:** collegamento rapido per adattare la scheda o aprire il dossier medico.
  6. **Programmazione ↔ Libreria Fonti ↔ Catalogo 3D:** citazioni scientifiche apribili in `PaperDetailModal` (`?paper=<id>`) ed esercizi cliccabili verso `ExerciseBiomechanicsModal`, con CTA `"Vai a Programmazione"` e badge di cautela RTP.

---

## 3. Design Tokens Estratti e Mappatura CSS

Allineamento con `tokens-extracted.css` e `src/styles/shell-and-layout.css`:

```css
:root {
    --t7-sidebar-expanded-width: 240px;
    --t7-sidebar-collapsed-width: 64px;
    --t7-subtab-rail-height: 44px;
    --t7-subtab-rail-gap: 0.45rem;
    --t7-bottom-sheet-max-height: 65vh;
    --t7-transition-shell: 180ms cubic-bezier(0.4, 0, 0.2, 1);
    --t7-touch-target-min: 44px;
}
```

### Component Blueprint: `.t7-subtab-rail`
```css
.t7-subtab-rail {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--t7-subtab-rail-gap, 0.45rem);
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    padding-bottom: 0.2rem;
}
.t7-subtab-rail::-webkit-scrollbar {
    display: none;
}
.t7-subtab-rail > button {
    flex: 0 0 auto;
    white-space: nowrap;
    min-height: var(--t7-touch-target-min, 44px);
    scroll-snap-align: start;
}
```

### Component Blueprint: `GlobalCommandPalette`
- Hook di accessibilità riusato: `useModalDialog` (gestione Escape, focus trap, ripristino focus).
- Scorciatoia globale: `(metaKey || ctrlKey) && key.toLowerCase() === 'k'` (ignorata solo se non pertinente, con toggle apertura/chiusura).
- Sorgenti dati indicizzate lato client:
  - Moduli navigabili filtrati per piano e ruolo attivo.
  - Atleti/contesto squadra dal contesto globale.
  - Esercizi dal catalogo locale (328 voci) con navigazione diretta.

---

## 4. Checklist di Integrazione (Blocchi U1–U4)

### Blocco U1 — Stabilità, Privacy e Continuità Stato
- [ ] Macrociclo: impedire reset a Fase 1 / Sessione 1 durante l'edit inline tramite `lastEmittedMacrocycleRef`.
- [ ] Wizard Programmazione: persistere `WizardDraftState` per `{ athleteId, siloPartition }` su `athleteScopedStorage`.
- [ ] Wizard Session Card: visualizzare `0%` quando `% 1RM` è zero anziché `"Auto"`; rimuovere pulsante `"+ Nuova Scheda"` duplicato.
- [ ] RAG / Proxy: azzerare risposte, ricevute ed errori al cambio di `[athleteId, role, dataSilo]` e resettare `event.target.value = ''` in `finally`.
- [ ] Video & Biomeccanica: prop `seekRequest` per Telestrator, reset goniometro/dimensioni al cambio `src` (`key={mediaSource.url}`), riavvio stream WebRTC al cambio camera (`facingMode`).
- [ ] Pulizia testi `.ts` (Regola 11) e stili orfani (`MultiParamFilterBar`, `PrivateStaffChatView` disabled Send).

### Blocco U2 — Handoff Cross-Modulo
- [ ] Estensione `hashRouter.ts` e `App.tsx` per `?workoutId=&title=&from=`, `?paper=`, `?date=` e `history.pushState` su `#workout-player`.
- [ ] Isolamento bozza sessione nel `WorkoutPlayerView` per `sessionKey`, pulsante Indietro consapevole dell'origine e CTA `"Avvia nel Player"` in `WizardSessionCard`.
- [ ] `SeasonCalendarView`: filtro agenda al clic sulla data, instradamento `test` verso `#readiness` / `#analisi`, allineamento altezza select fuso orario.
- [ ] Azioni rapide su `MicrocycleCalendarWidget`, `TeamHealthAlertsBanner`, `CertifiedT7CardsHistory`, `RosterListView`, `AthleteMedicalRecordDrawer` e `LoadModulationAdvisory`.
- [ ] `SourcesView` (`?paper=<id>`), `ProgramRationaleSection`, `MacrocycleExportRationalePanel`, `ExerciseBiomechanicsModal` e `FavoritesView` collegati bidirezionalmente.

### Blocco U3 — Ergonomia Shell e Command Palette
- [ ] `.t7-subtab-rail` su `AnalysisView` e `ProgrammingView`, etichette `#analisi` concise e titolo dinamico dello strumento attivo.
- [ ] `BottomNav` con `aria-controls` condizionale, `maxHeight: '65vh'`, `overflowY: 'auto'`, badge compatti `'Pro'`/`'Club'` e rimozione CSS `.bottom-nav` morto (~105 righe).
- [ ] `ContextSelectorTrigger` con `title={fullLabel}`.
- [ ] Nuovo componente `GlobalCommandPalette.tsx` (`Cmd/Ctrl+K` + trigger compatto in `GlobalHeader`).
- [ ] Sidebar desktop collassabile (`240px ↔ 64px` persistito in `localStorage`) e aggiornamento `sw.js` (`t7-workout-v144` → `t7-workout-v145`).

### Blocco U4 — Verifica Interattiva Browser & Rilascio
- [ ] Audit live su `1440×900` e `390×844` con 0 errori console e 0 overflow orizzontale.
- [ ] Verifica persistenza bozza wizard, carico `0%`, `"Avvia nel Player"`, `Cmd/Ctrl+K`, filtro date calendario, isolamento sessione player, quick-jump Roster e rail sub-tab singola riga mobile.
- [ ] `py test_check.py`, `npm run depcheck`, `npm run build` e push su `origin/main`.
