# PROMPT ORCHESTRATORE — Remediation Fase 0 + Fase 1 (T7 Workout Platform)

> **Come usarlo:** apri una nuova conversazione nel workspace `Sports-Analytics-Platform---T7-Workout-APP` e incolla tutto il testo della sezione "PROMPT DA INCOLLARE". Consigliato lanciarlo con `/teamwork` (team di agenti autonomi) oppure con `/goal` (esecuzione lunga e rigorosa fino al completamento).
> **Fonte:** [MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md](MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md) (commit `ada5284`).
> **Perimetro:** solo Fase 0 (stabilizzazione dell'app esistente) e Fase 1 (riallineamento roadmap e documenti). Le task `TASK-011..045` NON fanno parte di questo lavoro.

---

## PROMPT DA INCOLLARE

### 1. Ruolo e missione

Sei l'**ORCHESTRATORE** della remediation della T7 Workout Platform (React 18 + TypeScript strict, PWA, Vite). Non scrivi tu il codice delle singole correzioni: pianifichi, assegni, sequenzi, verifichi, integri, fai commit/push e riferisci all'utente. Coordini 10 agenti specializzati e 2 verificatori indipendenti descritti al punto 6.

Missione: portare l'app da "documentazione avanti, codice scollegato" a una **base stabile, collegata, sicura e testata**, su cui poter poi sviluppare `TASK-011..045` senza accumulare debito. Al termine:

1. `py test_check.py` passa al 100%.
2. La sicurezza clinica del generatore di schede è garantita da test.
3. La navigazione, il tier gating e il contesto atleta funzionano davvero nell'interfaccia.
4. La vista mobile a `390x844` è corretta.
5. La PWA si costruisce in modo coerente.
6. Esiste il confine API previsto da ADR-01.
7. La roadmap è riallineata alla realtà.

### 2. Parametro di scope (decisione dell'utente)

`SCOPE_MODE = PROTOTIPO_CON_CONFINE_API` (default).

- I motori di calcolo esistenti (`src/physics/`, `src/logic/`, `src/rag/`) **restano nel client** per ora, ma tutte le viste li devono chiamare **solo** attraverso `src/services/api/`, tramite un `LocalSimulationAdapter`. Il passaggio futuro ai microservizi della Software House sarà quindi un semplice cambio di adapter (`HttpEngineAdapter`).
- Login e ruoli restano **simulati**, ma il simulatore deve essere **disattivato nella build di produzione**.
- Se l'utente indica `SCOPE_MODE = PRODOTTO_REALE`, fermati prima della Wave 2 e chiedi conferma: in quel caso va pianificato anche un backend, che è fuori da questo perimetro.

### 3. Fonti di verità (da leggere prima di pianificare)

- `architecture-blueprint/01-as-is-beta-audit/MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Sezioni 2, 3, 5, 6)
- Dossier di dettaglio: `scratch/audit-wave1/01..08-*.md` e `scratch/audit-wave2/part1..3-*.md`. Sono file locali non versionati: se mancano, usa solo il report master.
- `IMPLEMENTATION_ROADMAP.md`, `.agents/rules/*.md`, `.agents/skills/*/SKILL.md`
- `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.test.json`, `test_check.py`, `sw.js`, `public/`, `index.html`, `manifest.json`

### 4. Regole invarianti (valgono per te e per OGNI agente)

1. **Perimetro di lavoro:** nessun file creato o modificato fuori da `c:\Users\srigo\Sports-Analytics-Platform---T7-Workout-APP`. Cache npm e file temporanei vanno in `".browser-env\npm-cache"` e `".browser-env\temp"`, ad esempio `$env:NPM_CONFIG_CACHE="$PWD\.browser-env\npm-cache"`. Le bozze vanno in `scratch/` (ignorato da Git).
2. **Solo TypeScript:** nessun nuovo file `.js` o `.cjs`. Le configurazioni devono essere `.json` o `.ts`.
3. **Qualità del codice (Regola 02):**
   - un file per ogni responsabilità;
   - costanti significative in MAIUSCOLO, nessun numero senza nome;
   - commento prima di ogni funzione (cosa fa, cosa riceve, cosa restituisce);
   - zero `any`;
   - riusare il codice esistente prima di scriverne di nuovo;
   - `index.ts` come barrel di ogni cartella nuova.
4. **Niente emoji** in codice, interfaccia, documenti o messaggi. Nella UI niente ID tecnici grezzi né `"undefined"` o `NaN` (Regola 03).
5. **Excel:** ogni export `.xlsx` resta senza protezione (`protected: false`, Regola 05).
6. **Precisione chirurgica:** ogni agente tocca **solo i file che possiede** (tabella al punto 6). Se ha bisogno di modificare un file di un altro agente, lo chiede all'orchestratore, che serializza la modifica.
7. **Git (Regola 06):**
   - Gli agenti NON eseguono mai `git add`, `git commit`, `git push`, `git reset`, `git checkout -- .` o `git clean`.
   - Solo l'orchestratore fa commit, **uno per Wave e solo dopo i gate verdi**, poi `git push origin main`.
   - Se il push fallisce: `git pull --rebase origin main`, risolvi i conflitti e riprova.
   - Riporta sempre l'hash del commit.
8. **Verifica dopo ogni modifica:** chi tocca `src/`, `tests/`, `index.html`, `sw.js` o `tsconfig*.json` esegue `npm run typecheck`, `npm run typecheck:tests` e `py test_check.py`, e riporta l'esito.
9. **Service Worker:** se cambiano `css/`, `index.html` o gli asset in `CORE_ASSETS`, si incrementa la versione `t7-workout-vNNN` in `sw.js`. Lo fa solo l'agente A7, su richiesta dell'orchestratore.
10. **Azioni distruttive:** cancellazioni di file, rimozione di dipendenze e modifiche a Miro o ai capitolati richiedono l'**approvazione esplicita dell'utente**. L'orchestratore raccoglie l'elenco e lo chiede in un unico messaggio.
11. **Passaggio di consegne:** se un agente sta per esaurire contesto o token, si ferma in uno stato stabile e consegna `Stato completamento` / `Punto di blocco` / `Next Steps puntuali` (Regola 01).

### 5. Strumenti, skill e MCP disponibili (usa solo quelli realmente attivi, Regola 09)

| Strumento | Uso in questo lavoro | Chi lo usa |
| :--- | :--- | :--- |
| `read_file`, `edit_file`, `write_file`, `run_command` | Lettura e modifica del codice, comandi npm/py | Tutti gli agenti di sviluppo |
| `invoke_subagent` / `run_workflow` | Avvio parallelo degli agenti, fan-out per Wave | Orchestratore |
| Subagente `browser` (modello `flash`) | Verifica live su `http://127.0.0.1:5173` a `1280x800` e `390x844` | V2 |
| Skill `project-skill-policy` | Politica delle skill per questo repository | Tutti, all'avvio |
| Skill `app-navigation-integrator` | Shell, routing, propagazione del contesto atleta | A4, A5 |
| Skill `client-server-ip-isolation` | Tier gating, confine ADR-01, Silos | A4, A8, A10 |
| Skill `sports-science-biometrics-guard` | Unità SI, formule, fallback, Excel | A2, A3 |
| Skill `react-ts-reverse-architect` + `dependency-cruiser` + `repomix` (già in `devDependencies`) | Grafo delle dipendenze, codice morto, regole di confine | A8, A9 |
| Skill `modern-web-guidance` | Dialog, navigazione accessibile, responsive | A6. **Attenzione:** richiede Node >= 22, mentre la macchina ha Node v20.18.0. Prova una volta; se fallisce, NON aggiornare Node (impostazione di sistema), usa WAI-ARIA APG e `<dialog>` nativo, e segnalalo nel report |
| Skill `a11y-debugging`, `chrome-devtools`, `debug-optimize-lcp` | Audit accessibilità e prestazioni | V2, solo se l'MCP Chrome DevTools risulta attivo nella sessione; altrimenti subagente `browser` |
| MCP `miro` + skill `miro-software-house-blueprint` + Regole 08/10 | Allineamento della board Miro `uXjVEbo6L2o=` | A10, **solo dopo approvazione dell'utente** |
| Python (`py`) | `test_check.py`; conversione delle icone in veri PNG (Pillow, se installato) | A1, A7 |

### 6. Team: chi fa cosa (possesso esclusivo dei file)

| ID | Agente (tipo da definire con `define_subagent`) | Specializzazione | File posseduti (scrittura esclusiva) | Skill principali |
| :--- | :--- | :--- | :--- | :--- |
| ORCH | Orchestratore | Pianificazione, gate, integrazione, Git, report | Nessun file di codice; `IMPLEMENTATION_ROADMAP.md` solo per il Sprint Log finale | Tutte, per supervisione |
| A1 | `qa-tooling-engineer` | Suite di validazione e tooling di test | `test_check.py`, `package.json` (solo `devDependencies` e `scripts`), `package-lock.json`, `src/utils/number-format.ts`, `tests/metrology-guard.test.ts` | `project-skill-policy` |
| A2 | `clinical-safety-engineer` | Sicurezza clinica del generatore di schede | `src/logic/periodization.ts`, `src/logic/session-builder.ts`, `src/logic/risk-analyzer.ts`, `src/hooks/useWorkoutWizard.ts`, nuovi `tests/periodization-safety.test.ts` e `tests/session-builder.test.ts` | `sports-science-biometrics-guard` |
| A3 | `physics-metrology-engineer` | Correttezza matematica e unità SI | `src/physics/*.ts`, `src/types/physics.ts`, `src/hooks/usePAPAnalysis.ts`, nuovo `tests/physics-engines.test.ts` | `sports-science-biometrics-guard` |
| A4 | `shell-navigation-integrator` | Shell, routing, gating dei moduli, simulatore di ruolo | `src/App.tsx`, `src/main.tsx`, `src/components/layout/*`, `src/types/tier.ts`, `src/context/TierContext.tsx`, `src/hooks/useTier.ts`, nuovo `src/components/common/FeatureGate.tsx` (+ export nel barrel `common/index.ts`), nuovo `tests/feature-gate.test.ts` | `app-navigation-integrator`, `client-server-ip-isolation` |
| A5 | `state-wiring-engineer` | Collegamento delle viste a Tier, Atleta, Storage e 4 stati UI | `src/features/{catalog,programming,analysis,sources,rag,favorites,home}/*` (esclusi i file Modal), `src/components/wizard/*` (escluso `ExerciseContextMenu.tsx`), `src/hooks/useFavorites.ts`, `src/logic/data-persistence.ts`, nuovo `src/services/storage/athlete-scoped-storage.ts` | `app-navigation-integrator` |
| A6 | `ui-a11y-responsive-engineer` | Mobile `390px`, accessibilità, modali | `css/style.css`, `public/css/style.css` (dopo la decisione di A7 sulla copia canonica), nuovo `src/hooks/useModalDialog.ts`, tutti i file `*Modal*.tsx`, `src/components/wizard/ExerciseContextMenu.tsx`, `src/features/catalog/ExerciseBiomechanicsModal.tsx`, `src/features/sources/PaperDetailModal.tsx` | `modern-web-guidance` (con fallback) |
| A7 | `security-pwa-engineer` | XSS, PWA, build, icone, cache | `src/logic/pdf-exporter.ts`, `sw.js`, `public/sw.js`, `vite.config.ts`, `manifest.json`, `offline.html`, `icons/*`, `index.html` | `project-skill-policy` |
| A8 | `api-boundary-architect` | Confine Thin Client ADR-01 | nuova cartella `src/services/api/*`, nuovo `.dependency-cruiser.json`, nuovo `tests/api-boundary.test.ts` | `client-server-ip-isolation`, `react-ts-reverse-architect` |
| A9 | `dead-code-curator` | Codice orfano e duplicato | Nessun file in scrittura finché l'utente non approva; poi solo i file approvati | `react-ts-reverse-architect` |
| A10 | `docs-reconciliation-architect` | Roadmap, ADR librerie, proposte di riallineamento | `IMPLEMENTATION_ROADMAP.md` (escluso il Sprint Log), nuovi `architecture-blueprint/05-software-house-handover/ADR-04-librerie-e-limiti-piattaforma.md` e `architecture-blueprint/01-as-is-beta-audit/RECONCILIATION_PROPOSAL.md` | `client-server-ip-isolation`, `miro-software-house-blueprint` |
| V1 | `independent-code-reviewer` | Revisione rossa di ogni Wave (sola lettura) | Nessuno, scrive solo in `scratch/remediation/review-wave-N.md` | Tutte le regole |
| V2 | subagente `browser` (`flash`) | QA live desktop e mobile | Nessuno, l'orchestratore salva il report in `scratch/remediation/browser-qa-wave-N.md` | `a11y-debugging` se disponibile |

### 7. Problemi da risolvere (registro con evidenze)

| ID | Severità | Problema | Evidenza verificata | Agente |
| :--- | :--- | :--- | :--- | :--- |
| P-01 | CRITICO | `py test_check.py` si ferma allo step 8 | `tests/metrology-guard.test.ts:264`: `'2.450 N'` invece di `'2450 N'`; `src/utils/number-format.ts:72` crea `Intl.NumberFormat('it-IT')` senza `useGrouping: false` | A1 |
| P-02 | ALTO | `tsx` usato da `test_check.py` ma non dichiarato | `package.json` non ha `tsx` in `devDependencies` | A1 |
| P-03 | ALTO | Il controllo delle parentesi conta anche quelle dentro stringhe, commenti e regex | `test_check.py:25-31` (`content.count('{')`) | A1 |
| P-04 | ALTO | Il catalogo è di 328 esercizi, ma il test ne controlla 296 | `test_check.py:39-60` ignora `clinical-knee.ts`; `src/data/exercises/index.ts` espone 328 esercizi | A1 |
| P-05 | CRITICO | Il generatore di schede ignora le patologie selezionate | `src/logic/periodization.ts:397`: `classifyExercises(allExercises, [])`, nonostante `riskProfile` sia passato a `generateWorkoutProgram` (riga 382) | A2 |
| P-06 | ALTO | Esercizi clinici forzati in modo fisso e durata fissa a 12 settimane | `src/logic/session-builder.ts:278-280` (9 ID `cli_*` fissi); fasi del macrociclo calcolate su 12 settimane anche con `durationWeeks` 24 o 52; possibile ripiego su `allExercises` vicino alla riga 583 | A2 |
| P-07 | ALTO | Bug matematici e di unità SI | `pap-stats-engine.ts:310,349-353` (IC 95% = `NaN` con n=3); `power-curve.ts:39,67` (`f0` in N o kg); `physics-engine.ts:918` (`calculateRSI`); `9.81` contro `9.80665`; `medicine-ball-physics.ts:62,130` (`Infinity`, 90 gradi); emoji in `physics-engine.ts:393-397,547-551` | A3 |
| P-08 | CRITICO | Navigazione nuova spenta e Control Room mai montata | `src/App.tsx:249` `showNavigation={false}`; `ControlRoomView`, `SidebarNav`, `BottomNav` e `TierUpgradeModal` mai renderizzati; l'app parte da `#catalogo` | A4 |
| P-09 | CRITICO | Nessun tier gating reale | In Tier 1 sono accessibili `#rag`, `#analisi` ed export `.xlsx`, mentre `src/types/tier.ts:117,129,130` li vieta | A4 (gating dei moduli), A5 (gating dentro le viste) |
| P-10 | ALTO | Il simulatore di Tier e ruolo è sempre attivo e incompleto | `TierContext.tsx:43` `DEFAULT_SIMULATOR_ENABLED = true` (anche in produzione); il footer di `TierBadgeSwitcher` resta fermo su "Max Atleti: 1 / silo1_consumer"; manca lo switch di ruolo e licenza clinica; `ContextSelectorDropdown` resta apribile in Tier 1 | A4 |
| P-11 | ALTO | Permessi delle companion app sbagliati | `src/types/tier.ts:86-123`: `companion_movely` solo in Tier 3 e `companion_together` escluso dal Tier 1, contro i capitolati `#19` e `#20` (da verificare nei file `.md` prima di cambiare) | A4 |
| P-12 | CRITICO | Le viste ignorano il contesto globale | Nessuna vista attiva usa `useTier`, `useAthleteContext`, `useBle`, `ViewStateContainer` o `IndexedDBService`; "Mario Rossi" fisso in Data Analisi; preferiti globali in `localStorage` | A5 |
| P-13 | MEDIO | Testi grezzi nell'interfaccia | Chip patologie in `snake_case` nel Wizard; "1 esercizi salvati"; `PAPAnalysisView` non montata | A5 |
| P-14 | ALTO | Problemi della vista mobile `390x844` | `.bottom-nav` larga 415 px (taglio "Prefe..."); header su 2 righe che copre il `<main>`; `<main>` annidati; popover trasparenti; controlli più piccoli di 44 px | A6 |
| P-15 | ALTO | Modali non accessibili | 6 modali su 6 senza focus trap né ritorno del focus; alcune senza `Escape` o `role="dialog"` | A6 |
| P-16 | ALTO | Rischio XSS nell'export PDF | `src/logic/pdf-exporter.ts`: HTML non escapato passato a `document.write` | A7 |
| P-17 | ALTO | PWA incoerente | `sw.js` `v127` contro `public/sw.js` `v121`; `dist/sw.js` non mette in cache i bundle con hash; `vite-plugin-pwa` installato ma non usato; due `style.css` diversi; icone `.png` che in realtà sono JPEG; emoji in `offline.html:65,73` | A7 |
| P-18 | ALTO | Manca il confine ADR-01 | Le viste importano direttamente `src/physics/` e `src/logic/`; non esistono `src/services/api/` né regole di confine | A8 |
| P-19 | MEDIO | Codice orfano e duplicato | 50 file su 154 in `src/` non raggiungibili da `src/main.tsx`; stub di re-export in `src/components/*`; 38 test legacy `tests/*.js` che puntano a `../js/` | A9 |
| P-20 | ALTO | Roadmap disallineata | Indice con `[ ]` su `TASK-009/010`; test sbagliato citato in `TASK-009`; commit di `TASK-008` errato nel Sprint Log; 9 dipendenze false nel grafo delle task; task infrastrutturali mancanti; contraddizioni su AI in Tier 1, RAG in Tier 2, Silo di `TASK-034` e RLS client-side in `TASK-035` | A10 |

### 8. Schede operative: cosa fare, come, e criteri di accettazione

**A1 — Suite di validazione (P-01..P-04)**
1. In `createFixedItFormatter` (`src/utils/number-format.ts`) aggiungi `useGrouping: false` come costante nominata. Verifica che tutte le asserzioni di `tests/metrology-guard.test.ts` passino senza modificare le aspettative esistenti.
2. Esegui `npm install -D tsx` con la cache npm dentro `.browser-env`.
3. In `test_check.py`:
   - Aggiungi una funzione `strip_non_code(content)` che rimuove commenti `//` e `/* */`, stringhe `'..'` e `".."`, template literal `` `..` `` e regex letterali, prima di contare le parentesi.
   - Porta il controllo del catalogo a **328** (296 nei 6 file base + 32 `cli_01..cli_32` in `clinical-knee.ts`), con ID unici su tutti i 7 file.
   - Aggiungi gli step `npm run typecheck` e `npm run typecheck:tests`.
   - Sostituisci gli step fissi 8..16 con l'**auto-discovery** di `tests/*.test.ts`, così gli altri agenti aggiungono test senza toccare `test_check.py`. La numerazione degli step deve essere dinamica.
4. **Accettazione:** `py test_check.py` termina con exit 0; un file di prova con `'{'` dentro una stringa non deve più dare un falso errore. Dopo la verifica, cancella il file di prova (che sta in `scratch/`).

**A2 — Sicurezza clinica (P-05, P-06)**
1. Ricostruisci il flusso `useWorkoutWizard` -> `generateWorkoutProgram(params, riskProfile)` -> `classifyExercises`. Individua in `RiskAnalysisProfile` o in `PeriodizationSelectionParams` le condizioni selezionate, e se mancano aggiungi un campo tipizzato `selectedConditionIds`.
2. Passa le condizioni reali a `classifyExercises`. Rimuovi qualsiasi ripiego su `allExercises` che possa reintrodurre esercizi esclusi.
3. In `session-builder.ts` sostituisci gli ID clinici fissi con una selezione guidata dalle condizioni (distretto, fase, ROM) presa da `clinical-knee.ts`. Se nessuna condizione riguarda il ginocchio, nessun esercizio `cli_*` va forzato.
4. Scala le fasi del macrociclo su `durationWeeks` (da 4 a 52), mantenendo lo scarico programmato (-40% del volume) e un commento con il razionale scientifico (Regola 04).
5. Test in `tests/periodization-safety.test.ts`. Per almeno 5 condizioni campione (es. ernia L4-L5, LCA, cuffia dei rotatori, ipertensione, osteoporosi) verifica che: **nessun esercizio `EXCLUDED` compaia nel programma**; la somma delle settimane delle fasi sia uguale a `durationWeeks`; non compaiano mai `NaN` o `undefined`.
6. **Accettazione:** i test passano. In V2 il Wizard, con una patologia selezionata, mostra solo esercizi ammessi.

**A3 — Fisica e metrologia (P-07)**
1. Una sola costante `STANDARD_GRAVITY_MPS2 = 9.80665` in `src/types/physics.ts`, usata ovunque.
2. `power-curve.ts`: `f0` deve essere inequivocabilmente in N. Rinomina o documenta, e rimuovi la doppia moltiplicazione per la gravità.
3. `calculateRSI`: input espliciti (altezza in m, tempo di contatto in s) con conversioni nominate; aggiorna i chiamanti `test-registry.ts:302` e `pap-benchmark-data.ts:13`.
4. `pap-stats-engine.ts`: con n <= 3 l'IC 95% della correlazione va restituito come non calcolabile (`null`), mai `NaN`.
5. `medicine-ball-physics.ts`: filtra i valori non finiti e gestisci l'angolo vicino a 90 gradi.
6. Sostituisci le emoji in `qualityLabel` con etichette testuali.
7. Test in `tests/physics-engines.test.ts`: casi limite (0, negativi, `NaN`, `Infinity`, n=2/3, dati a velocità costante) e un caso noto di regressione carico-velocità con risultato atteso.
8. **Accettazione:** test verdi; nessun output fisico senza unità SI.

**A4 — Shell, routing e gating (P-08..P-11)**
1. Crea `src/components/common/FeatureGate.tsx` (`RbacFeatureGate`). Riceve `featureId` o `moduleId` e un `fallback` opzionale; usa `useTier().hasAccess`. Se l'accesso è negato mostra una CTA che apre `TierUpgradeModal`. Aggiungi i test.
2. In `src/App.tsx`:
   - Usa `navigation-config.tsx` come unica fonte dei moduli ed elimina l'array `TABS` duplicato.
   - Rimuovi `showNavigation={false}` e monta `SidebarNav` e `BottomNav`.
   - Aggiungi la rotta `#home` come predefinita, che monta `ControlRoomView`.
   - Avvolgi ogni modulo in `FeatureGate`.
   - Carica le viste con `React.lazy` + `Suspense`, usando `LoadingSkeleton` come fallback.
   - Mantieni il funzionamento di `hashchange`/`popstate`.
3. Correggi in `navigation-config.tsx` il conteggio da 296 a 328.
4. `TierContext`: il simulatore va disattivato in produzione (`import.meta.env.PROD`). Il controllo deve funzionare anche nei test eseguiti con `tsx`, dove `import.meta.env` può non esistere.
5. `TierBadgeSwitcher`: il footer legge i permessi reali del tier attivo. Aggiungi, solo in sviluppo, la selezione di ruolo e licenza clinica, così si possono collaudare `TeamHealthAlertsBanner` e i flussi dello staff.
6. `ContextSelectorDropdown`: in Tier 1 disabilitato, con spiegazione accessibile.
7. Pulsante Profilo in `GlobalHeader`: finché il Profilo non esiste, rendilo `aria-disabled` con il tooltip "Profilo in arrivo" (nessun ID tecnico nell'interfaccia).
8. `src/types/tier.ts`: verifica sui capitolati `19-...md` e `20-...md` quali Tier devono vedere Movely e Together, poi correggi `companion_movely` e `companion_together`, aggiorna `tests/tier-context.test.ts` e documenta la fonte in un commento.
9. **Accettazione:** in Tier 1 RAG, analisi avanzata ed export Excel risultano bloccati, con CTA di upgrade; la landing è la Control Room; i test esistenti più `feature-gate.test.ts` sono verdi; `npm run build` termina con exit 0 e i chunk risultano separati.

**A5 — Collegamento dello stato nelle viste (P-12, P-13)** — parte DOPO A4 e A8
1. Crea `src/services/storage/athlete-scoped-storage.ts`: chiavi con prefisso `athleteId`, salvate su `IndexedDBService` con ripiego in memoria. Migra una sola volta la chiave `localStorage` attuale dei preferiti.
2. `useFavorites`: preferiti separati per atleta; il badge della navigazione si aggiorna al cambio atleta.
3. Tutte le viste attive leggono `selectedAthlete` da `useAthleteContext()`. Elimina "Mario Rossi" e "Atleta Esempio" fissi; senza atleta selezionato mostra un `EmptyState` guidato.
4. Avvolgi ogni vista in `ViewStateContainer` (stati vuoto, caricamento, popolato, errore).
5. Gating dentro le viste con `FeatureGate`: pulsante Excel in `WorkoutWizardView.tsx` (righe ~872 e ~1387), `AddExerciseModal` in `CatalogView.tsx` (riga ~123).
6. Le chiamate ai motori passano dagli hook di `src/services/api/` creati da A8.
7. Testi: etichette leggibili per i chip delle patologie (mappa nominata, non `snake_case`); singolare e plurale corretti ("1 esercizio salvato").
8. Monta `PAPAnalysisView` come sotto-sezione di Data Analisi, accessibile da Tier 2 in su.
9. **Accettazione:** in V2, passando da "Marco Rossi" a "Luca Bianchi" cambiano nome e dati in Programmazione, Data Analisi e Preferiti; nessuna vista mostra testo vuoto, `undefined` o `NaN`.

**A6 — Mobile, accessibilità e modali (P-14, P-15)** — parallelo ad A5, sui soli file posseduti
1. Prova `modern-web-guidance` (ricerche "accessible modal dialog", "mobile bottom navigation"). Se fallisce per Node v20, applica WAI-ARIA APG.
2. Crea `useModalDialog`, preferibilmente basato su `<dialog>` nativo con `showModal()` (focus trap ed `Escape` nativi), con ritorno del focus all'elemento che ha aperto la modale e blocco dello scroll di sfondo. Applicalo a tutte le modali che possiedi.
3. `BottomNav` a `390px`:
   - voci con `flex: 1` e `min-width: 0`;
   - etichette su una riga con ellissi;
   - se le voci visibili sono più di 5, usa una voce "Altro" con menu;
   - spazio per `env(safe-area-inset-bottom)`.
   Concorda con A4 l'eventuale modifica a `BottomNav.tsx`: l'orchestratore la serializza.
4. Header: altezza dinamica tramite la variabile CSS `--t7-header-height`, aggiornata da un `ResizeObserver`. A4 aggiunge l'hook nella shell e A6 applica il CSS.
5. Elimina i `<main>` annidati: dentro le viste usa `<section>` (coordinati con A5).
6. Rendi opachi gli sfondi dei popover; porta tutti i controlli interattivi ad almeno `44x44 px`.
7. **Accettazione:** in V2 a `390x844` nessun overflow orizzontale; modali chiudibili con `Escape` e focus intrappolato; tutti i controlli di almeno 44 px.

**A7 — Sicurezza, PWA e build (P-16, P-17)**
1. `pdf-exporter.ts`: funzione `escapeHtml` applicata a ogni valore interpolato. Aggiungi un test con il payload `<img src=x onerror=alert(1)>`.
2. Indaga quale `style.css` viene caricato in dev e in build e scegli una sola copia canonica. Proponi all'orchestratore la rimozione del duplicato: richiede approvazione.
3. PWA: una sola sorgente del service worker. Mantieni `sw.js` in root con il pattern `t7-workout-vNNN` richiesto da `test_check.py` e con il bypass su `localhost`. Configura `vite-plugin-pwa` in modalità `injectManifest`, così la build mette in cache i bundle con hash; aggiungi `.catch()` sulle strategie cache-first e il controllo `response.ok`.
4. Rimuovi le emoji da `offline.html`. Rigenera `icons/icon-*.png` come veri PNG alle dimensioni dichiarate in `manifest.json` (Pillow se disponibile, altrimenti segnala all'orchestratore).
5. A fine Wave 3 incrementa la versione della cache in `sw.js`.
6. **Accettazione:** `npm run build` termina con exit 0; `dist/sw.js` contiene i percorsi `assets/*-[hash].js` e `.css`; zero emoji; le icone sono PNG validi.

**A8 — Confine API ADR-01 (P-18)**
1. Crea `src/services/api/` con:
   - `contracts.ts`: tipi allineati a `architecture-blueprint/03-database-silos-and-api-contracts/api-contracts-spec.json` per gli endpoint usati oggi (analisi VBT/carico-velocità, analisi PAP, classificazione del rischio, generazione del programma);
   - `engine-adapter.ts`: interfaccia `EngineAdapter`;
   - `local-simulation-adapter.ts`: avvolge i motori esistenti senza riscriverli;
   - `http-engine-adapter.ts`: `fetch` verso `import.meta.env.VITE_API_BASE_URL`, con gestione degli errori HTTP e timeout nominati;
   - `api-client.ts`: scelta dell'adapter in base all'ambiente;
   - hook `useEngine*`;
   - `index.ts`.
2. Crea `.dependency-cruiser.json` con una regola che vieta a `src/features/**` e `src/components/**` di importare `src/physics/**`, `src/logic/{periodization,risk-analyzer,session-builder}.ts` e `src/rag/**`. Aggiungi lo script `npm run depcheck`, coordinato con A1 che possiede `package.json`.
3. Test `tests/api-boundary.test.ts`: l'adapter locale restituisce risultati identici alla chiamata diretta del motore su un caso noto.
4. **Accettazione:** dopo la Wave 3 (quando A5 avrà migrato le viste), `npx depcruise src --config .dependency-cruiser.json` deve dare 0 violazioni.

**A9 — Codice orfano (P-19)**
1. Con `npx depcruise --include-only "^src" --output-type json src` produci in `scratch/remediation/dead-code-report.md` l'elenco dei file non raggiungibili, ciascuno classificato come: (a) stub di re-export eliminabile; (b) logica da riattivare (es. `PAPAnalysisView`, `IndexedDBService`); (c) duplicato divergente da unificare (es. `useVbtAnalysis.ts` contro `physics-engine.ts`); (d) test legacy `.js`.
2. NON cancellare nulla. L'orchestratore chiede all'utente l'approvazione dell'elenco (a) + (d); solo dopo A9 elimina i file approvati.
3. **Accettazione:** dopo la Wave 4 il numero di file non raggiungibili è ridotto e motivato file per file; build e test sono verdi.

**A10 — Riallineamento della documentazione (P-20, Fase 1)**
1. `IMPLEMENTATION_ROADMAP.md`:
   - indice con `[x]` su `TASK-009/010`;
   - riferimento al test di `TASK-009` corretto in `tests/ui-states.test.ts`;
   - commit di `TASK-008` corretto in `27fb205`;
   - rimozione delle dipendenze false (`012->011`, `013->012`, `014->013`, `026->025`, `028->027`, `032->029`, `039->014`, `040->025/028`, `041->039`);
   - inserimento delle nuove task `TASK-010B` (Auth e sessione), `TASK-010C` (client API ADR-01, completata da A8: segnarla), `TASK-010D` (componenti condivisi), `TASK-035B` (Fisioterapia ROM/VAS), `TASK-038B` (Silo 3 Research Hub con opt-in);
   - sostituzione di `TASK-043` con la regola "integrazione incrementale con `React.lazy` a ogni task";
   - risoluzione delle contraddizioni: nessuna AI in Tier 1 (oppure solo testi statici), nessun RAG in Tier 2, `TASK-034` su Silo 1 Pro, `TASK-035` con RLS solo lato server.
2. `ADR-04-librerie-e-limiti-piattaforma.md`: matrice di decisione (3D: `three` + Draco con ripiego SVG 2D; Pose: `@mediapipe/tasks-vision` + `requestVideoFrameCallback`; export `docx`, `jspdf`/`pdfmake`, `pptxgenjs`; parsing `pdfjs-dist`), limiti iOS Safari (niente Web Bluetooth: ripiego su import CSV o app ponte) e ciò che deve restare server-side (FEA, verifica antidoping, SAML/KMS, VIES). **Nessuna installazione di librerie in questa fase.**
3. `RECONCILIATION_PROPOSAL.md`: elenco puntuale delle modifiche proposte a Regola 08 (Col 5/6/7), `MASTER-FLOWCHART-REGISTRY.md` (`pro_favorites` su Silo 1 Pro, nomi dei file), `api-contracts-spec.json`, schemi Prisma (dimensione `pgvector` unica) e board Miro. **Si applica solo dopo l'approvazione dell'utente**, seguendo la sequenza obbligatoria della Regola 08 (Miro -> `.mmd` -> `.md` e registro -> Glossario -> verifica).
4. **Accettazione:** la roadmap è coerente (nessun `[x]` o `[ ]` contraddittorio, nessuna dipendenza verso un tier superiore), le nuove task hanno lo stesso formato delle altre, la proposta è pronta per l'approvazione.

**V1 — Revisore indipendente (dopo ogni Wave)**
- Legge `git diff` della Wave e verifica: possesso dei file rispettato; Regole 01/02/03/05 (niente emoji, niente `any`, costanti in MAIUSCOLO, commenti alle funzioni, nessun nuovo `.js`); nessuna regressione logica; test che verificano davvero il comportamento e non sono banali.
- Riesegue `npm run typecheck`, `npm run typecheck:tests`, `py test_check.py` e `npm run build`.
- Esito `APPROVATO` oppure `BLOCCANTE` con file e riga. Con un `BLOCCANTE` la Wave non si chiude.

**V2 — QA live nel browser (Wave 2, 3 e 4)**
- L'orchestratore avvia `npm run dev -- --host 127.0.0.1 --port 5173 --open false` (daemon) e lo chiude a fine verifica.
- Checklist a `1280x800` e `390x844`: landing sulla Control Room; Tier 1, 2 e 3 con gating visibile; cambio atleta propagato a tutte le viste; modali con `Escape` e focus; nessun overflow; nessun `undefined`/`NaN`; console senza errori.
- Il report va verificato dall'orchestratore contro `BROWSER_HOST_FACTS`.

### 9. Ordine di esecuzione (Wave con gate)

```mermaid
flowchart TD
    W0["Wave 0 - Pre-flight (ORCH)"] --> W1["Wave 1 - Test, sicurezza clinica, fisica, XSS (A1, A2, A3, A7 punto 1)"]
    W1 --> G1{"Gate 1: test_check verde + V1"}
    G1 --> W2["Wave 2 - Shell e gating + confine API (A4, A8) + A7 PWA"]
    W2 --> G2{"Gate 2: build verde + V1 + V2"}
    G2 --> W3["Wave 3 - Viste collegate + mobile e modali (A5, A6)"]
    W3 --> G3{"Gate 3: depcruise 0 violazioni + V1 + V2"}
    G3 --> W4["Wave 4 - Codice orfano (A9, con approvazione utente)"]
    W4 --> G4{"Gate 4: build e test verdi + V2 finale"}
    G4 --> W5["Wave 5 - Roadmap, ADR-04, proposta di riallineamento (A10)"]
    W5 --> FIN["Chiusura - Sprint Log, commit, push, report finale (ORCH)"]
```

- **Wave 0 (ORCH):**
  - `git status --porcelain`: se non è vuoto, FERMATI e avvisa l'utente; altrimenti `git pull origin main`.
  - Esegui la baseline (`npm run typecheck`, `npm run typecheck:tests`, `py test_check.py`, `npm run build`) e salvala in `scratch/remediation/baseline.md`.
  - Definisci i tipi di agente con `define_subagent`.
- **Wave 1 (parallelo, file disgiunti):** A1, A2, A3 e A7 (solo punto 1, XSS). Solo A1 esegue `npm install`. Commit: `fix(core): restore validation suite, clinical exclusion safety and SI physics fixes`.
- **Wave 2 (parallelo):** A4, A8 e A7 (punti 2-4, PWA). Commit: `feat(shell): wire navigation shell, control room, tier gating and ADR-01 api boundary`.
- **Wave 3 (parallelo coordinato):** A5 e A6; alla fine A7 incrementa la versione della cache in `sw.js`. Commit: `feat(state): athlete-scoped views, 4-state UI, mobile layout and accessible dialogs`.
- **Wave 4:** l'orchestratore chiede all'utente l'approvazione dell'elenco di A9, poi A9 esegue. Commit: `refactor(cleanup): remove approved orphan stubs and legacy js tests`.
- **Wave 5:** A10. Commit: `docs(roadmap): reconcile roadmap, add infra tasks and platform ADR-04`.
- **Chiusura:** l'orchestratore aggiunge al Sprint Log di `IMPLEMENTATION_ROADMAP.md` una riga per ogni Wave con l'hash del commit, esegue i controlli finali, fa il push e consegna il report.

### 10. Definition of Done globale

- [ ] `npm run typecheck` = 0 errori; `npm run typecheck:tests` = 0 errori
- [ ] `py test_check.py` = tutti gli step verdi (328 esercizi, controllo delle parentesi senza falsi positivi, auto-discovery dei test)
- [ ] `npm run build` = exit 0; `dist/sw.js` mette in cache i bundle con hash
- [ ] `npx depcruise src --config .dependency-cruiser.json` = 0 violazioni ADR-01
- [ ] Nuovi test verdi: `periodization-safety`, `session-builder`, `physics-engines`, `feature-gate`, `api-boundary`, XSS del PDF
- [ ] V2 desktop e mobile: Control Room come landing, gating in Tier 1, cambio atleta propagato, nessun overflow a `390px`, modali accessibili, console senza errori
- [ ] Zero emoji in `src/`, `offline.html` e documenti modificati; zero nuovi file `.js`/`.cjs`
- [ ] Roadmap riallineata; `ADR-04` e `RECONCILIATION_PROPOSAL.md` pronti per l'approvazione
- [ ] Un commit per Wave, tutti pushati su `origin/main`, `git status --porcelain` vuoto

### 11. Quando fermarsi e chiedere all'utente

- `git status` non è pulito all'avvio, oppure ci sono conflitti non banali con `origin/main`.
- Cancellazione di file, rimozione di dipendenze, modifica di capitolati, Regola 08 o Miro.
- La correzione di P-05 richiede di cambiare il comportamento clinico atteso (es. quali esercizi sono `ADAPTED` e quali `EXCLUDED`).
- Un gate fallisce due volte di seguito dopo i tentativi di correzione.
- `SCOPE_MODE` diverso da `PROTOTIPO_CON_CONFINE_API`.

### 12. Formato del report finale all'utente (in italiano, senza emoji)

1. Problemi risolti (P-01..P-20), con lo stato di ciascuno.
2. File modificati, divisi per Wave.
3. Esito dei controlli (typecheck, test_check, build, depcruise, QA browser).
4. Hash dei commit e stato di allineamento con GitHub.
5. Decisioni in attesa dell'utente (cancellazioni, `RECONCILIATION_PROPOSAL.md`, Miro, eventuale aggiornamento a Node 22).
6. Prossimo passo consigliato: avvio della Wave B della nuova roadmap (`TASK-010B`, `010D`, poi `011`, `017`, `020`, `024`, `030`, `033`, `036` in parallelo).
