# Master Verification & Action Plan 2026 — Audit Tecnico Consolidato AS-IS, Revisione Integrale 45 Task & Piano di Esecuzione (T7 Workout Platform)

**Documento Master:** `architecture-blueprint/01-as-is-beta-audit/MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md`  
**Stato Documento:** Verificato, Riconciliato ed Esecutivo (Wave 2 Consolidation)  
**Data Rilevazione & Consolidamento:** 2026-12-02  
**Perimetro Verificato:** [IMPLEMENTATION_ROADMAP.md](../../IMPLEMENTATION_ROADMAP.md) (righe 1-852), [CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md](../CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md), [00-MASTER-EXECUTION-PLAN.md](../00-MASTER-EXECUTION-PLAN.md), [MASTER-FLOWCHART-REGISTRY.md](../MASTER-FLOWCHART-REGISTRY.md), Capitolati `#01`..`#25`, Schemi Prisma Silo 1/2/3 (`schema-prisma-silo*.prisma`), [api-contracts-spec.json](../03-database-silos-and-api-contracts/api-contracts-spec.json), `.agents/rules/` (`01`, `02`, `03`, `04`, `05`, `08`), `ui-research/biomechanics-video-analysis-spec.md`, [package.json](../../package.json), [vite.config.ts](../../vite.config.ts), [test_check.py](../../test_check.py), `src/` (154 file), `tests/` (58 file), `css/`, `public/`, `dist/`, e ispezione browser live (`http://127.0.0.1:5173/` su `1280x800` e `390x844`).  
**Fonti Primarie Integrate:** Sintesi consolidata degli 8 dossier indipendenti Wave 1 (`scratch/audit-wave1/01..08`) e dei 3 rapporti analitici Wave 2A (`part1-app-and-ui-audit.md`, `part2-tasks-critical-audit.md`, `part3-master-action-plan.md`).  
**Legenda Severita:** `[CRITICO]` | `[ALTO]` | `[MEDIO]` | `[BASSO]` | `[OK]`  
**Legenda Stato Reale (`react-ts-reverse-architect`):** `[VERDE]` Implementato, cablato e conforme | `[GIALLO]` Parzialmente implementato, scollegato a runtime, o da rifattorizzare/riallineare | `[ARANCIONE]` Non ancora implementato o bloccato da revisione specifica/architetturale.

---

## Indice Navigabile

1. [Sezione 1 — Executive Summary & Riconciliazione Numerica delle Task](#sezione-1--executive-summary--riconciliazione-numerica-delle-task)
   - [1.1 Cruscotto Sintetico della Verifica Multi-Agente (Wave 1)](#11-cruscotto-sintetico-della-verifica-multi-agente-wave-1)
   - [1.2 Riconciliazione Esatta del Perimetro Task (IMPLEMENTATION_ROADMAP.md)](#12-riconciliazione-esatta-del-perimetro-task-implementation_roadmapmd)
   - [1.3 Tabella Riepilogativa delle Criticita per Severita](#13-tabella-riepilogativa-delle-criticita-per-severita)
2. [Sezione 2 — Audit Approfondito AS-IS dell'Applicazione Attuale, Motori, Data Layer & Live UI/UX](#sezione-2--audit-approfondito-as-is-dellapplicazione-attuale-motori-data-layer--live-uiux)
   - [2.1 Radiografia Strutturale & Dead-Code (src/)](#21-radiografia-strutturale--dead-code-src)
   - [2.2 Stato Globale, Storage, Sicurezza Client & Tier Gating](#22-stato-globale-storage-sicurezza-client--tier-gating)
   - [2.3 Analisi Live UI/UX, Responsivita Mobile (390x844) & Accessibilita](#23-analisi-live-uiux-responsivita-mobile-390x844--accessibilita)
   - [2.4 Motori Matematici, Scienze Motorie, Data Layer, PWA & Suite di Validazione](#24-motori-matematici-scienze-motorie-data-layer-pwa--suite-di-validazione)
3. [Sezione 3 — Falle Sistemiche, Contraddizioni Architetturali e Problemi Trasversali sulle Task](#sezione-3--falle-sistemiche-contraddizioni-architetturali-e-problemi-trasversali-sulle-task)
   - [3.1 Paradosso ADR-01 Thin Client vs Algoritmi Client-Side](#31-paradosso-adr-01-thin-client-vs-algoritmi-client-side)
   - [3.2 Falla Critica di Sicurezza GDPR Art. 9 & Art. 348 c.p. (TASK-035, TASK-037, TASK-012, TASK-014)](#32-falla-critica-di-sicurezza-gdpr-art-9--art-348-cp-task-035-task-037-task-012-task-014)
   - [3.3 Conflitti Documentali & Drift tra Regola 08, Registry, Capitolati e Prisma/API Contracts](#33-conflitti-documentali--drift-tra-regola-08-registry-capitolati-e-prismaapi-contracts)
   - [3.4 Dipendenze package.json Mancanti & Limiti Piattaforma Browser / iOS Safari PWA](#34-dipendenze-packagejson-mancanti--limiti-piattaforma-browser--ios-safari-pwa)
   - [3.5 Colli di Bottiglia del Grafo Dipendenze (DAG) & Anti-Pattern TASK-043](#35-colli-di-bottiglia-del-grafo-dipendenze-dag--anti-pattern-task-043)
   - [3.6 Funzioni & Task Mancanti / Sotto-Specificate](#36-funzioni--task-mancanti--sotto-specificate)
4. [Sezione 4 — Revisione Analitica Puntuale di Tutte le 45 Task (TASK-001..TASK-045)](#sezione-4--revisione-analitica-puntuale-di-tutte-le-45-task-task-001task-045)
   - [Macro-Sezione 1: Foundation & Storage (TASK-001..TASK-006)](#macro-sezione-1-architectural-foundation-typing-system--storage-engine-layer-0--task-001task-006)
   - [Macro-Sezione 2: Global Navigation Shell & 4-State UI (TASK-007..TASK-009)](#macro-sezione-2-global-navigation-shell--apple-grade-ui-system-layer-1--task-007task-009)
   - [Macro-Sezione 3: Home Control Room & Onboarding Multi-Tier (TASK-010..TASK-013)](#macro-sezione-3-home-control-room-identity--onboarding-multi-tier-colonna-1--flow-1a-1b-1c--home--task-010task-013)
   - [Macro-Sezione 4: Roster, EMR & Comunicazioni Interne (TASK-014..TASK-016)](#macro-sezione-4-gestione-roster-cartella-clinica--comunicazioni-interne--task-014task-016)
   - [Macro-Sezione 5: Catalogo Esercizi & Avatar 3D (TASK-017..TASK-019)](#macro-sezione-5-catalogo-esercizi--avatar-3d-multi-tier-colonna-2--flow-2a-2b-2c--task-017task-019)
   - [Macro-Sezione 6: Programmazione, Workout Player & Readiness (TASK-020..TASK-023)](#macro-sezione-6-programmazione-workout-player--readiness-colonna-3--flow-3a-3b-3c--task-020task-023)
   - [Macro-Sezione 7: Data Analisi, Video Biomeccanica, VBT & Telemetria (TASK-024..TASK-029)](#macro-sezione-7-data-analisi-video-biomeccanica-vbt--telemetria-colonna-4--flow-4a-4b-4c--task-024task-029)
   - [Macro-Sezione 8: Libreria Fonti Scientifiche & AI Studio (TASK-030..TASK-032)](#macro-sezione-8-libreria-fonti-scientifiche--ai-studio-colonna-5--flow-5a-5b-5c--task-030task-032)
   - [Macro-Sezione 9: Preferiti Multi-Tier (TASK-033..TASK-035)](#macro-sezione-9-preferiti-multi-tier-colonna-6--flow-6a-6b-6c--task-033task-035)
   - [Macro-Sezione 10: Diario Nutrizione e Stile di Vita (TASK-036..TASK-038)](#macro-sezione-10-diario-nutrizione-e-stile-di-vita-colonna-7--flow-nut-1a-2b-3c--task-036task-038)
   - [Macro-Sezione 11: Profilo Personale, Hub Dispositivi, Monetizzazione & Bridges (TASK-039..TASK-042)](#macro-sezione-11-profilo-personale-hub-dispositivi-monetizzazione--bridges-layer-8--task-039task-042)
   - [Macro-Sezione 12: Integration, Service Worker PWA & System Certification (TASK-043..TASK-045)](#macro-sezione-12-integration-service-worker-pwa--system-certification-layer-9--task-043task-045)
   - [Riepilogo Quantitativo Copertura Audit (45 / 45 Task Verificate)](#riepilogo-quantitativo-copertura-audit-45--45-task-verificate)
5. [Sezione 5 — Piano di Azione Strategico & Operativo in 3 Fasi ("Cosa e Come Fare")](#sezione-5--piano-di-azione-strategico--operativo-in-3-fasi-cosa-e-come-fare)
   - [FASE 0 — Sprint Immediato di Stabilizzazione, Bugfix e Allineamento App Attuale (Azioni 0.1..0.5)](#fase-0--sprint-immediato-di-stabilizzazione-bugfix-e-allineamento-app-attuale-prerequisito-bloccante-prima-di-task-011)
   - [FASE 1 — Rettifica Architetturale della Roadmap, Dipendenze Tecniche e Allineamento Documentale (Azioni 1.1..1.3)](#fase-1--rettifica-architetturale-della-roadmap-dipendenze-tecniche-e-allineamento-documentale)
6. [Sezione 6 — Nuova Sequenza Ottimizzata di Esecuzione in Wave Parallele (TASK-011..TASK-045) & Definition of Done](#sezione-6--nuova-sequenza-ottimizzata-di-esecuzione-in-wave-parallele-task-011task-045--definition-of-done)
   - [6.1 Componenti Trasversali Riusabili (Shared Primitives — TASK-010D)](#61-componenti-trasversali-riusabili-shared-primitives--task-010d)
   - [6.2 Nuovo Grafo Dipendenze Sbloccato (Wave A -> Wave E)](#62-nuovo-grafo-dipendenze-sbloccato-wave-a---wave-e)
   - [6.3 Checklist di Collaudo e Definition of Done (DoD) per Ogni Wave](#63-checklist-di-collaudo-e-definition-of-done-dod-per-ogni-wave)
   - [Riepilogo Sequenza Esecutiva Immediata (Prossimi 3 Passi)](#riepilogo-sequenza-esecutiva-immediata-prossimi-3-passi)

---

## SEZIONE 1 — Executive Summary & Riconciliazione Numerica delle Task

### 1.1 Cruscotto Sintetico della Verifica Multi-Agente (Wave 1)

L'audit completo della piattaforma T7 Workout Platform e stato condotto da **8 agenti indipendenti in Wave 1**, suddivisi in **5 Task & Blueprint Auditors** (perimetro `TASK-001`..`TASK-045`, DAG, Capitolati `#01..#25`, Companion `#19..#22`, Schemi Prisma Silo 1/2/3 e `api-contracts-spec.json`) e **3 App & UI Auditors** (perimetro codice sorgente `src/`, motori matematici/clinici, build Vite/PWA, test suite e ispezione browser live desktop/mobile).

| Agente Wave 1 | Dossier di Riferimento | Perimetro Ispezionato | Esito Sintetico & Principale Riscontro |
| :--- | :--- | :--- | :--- |
| **Auditor 01** | `01-tasks-001-to-016.md` | `TASK-001..016`, Flow `1A/1B/1C`, Prisma Silo 1/2 | `[CRITICO]` `ControlRoomView` (`TASK-010`) e Shell (`TASK-008`) bypassate in `App.tsx`; DAG bloccante `011->012->013->014`; assenza `AuthContext` e ruolo switcher; disallineamenti TOC/commit in Roadmap. |
| **Auditor 02** | `02-tasks-017-to-023.md` | `TASK-017..023`, Flow `2A/2B/2C` & `3A/3B/3C` | `[CRITICO]` Mancano `three`, `docx`, `jspdf`, `mp4box.js` e tutti gli asset `.glb`/`.mp4`; bug `periodization.ts:397` (`classifyExercises(allExercises, [])`); contraddizioni AI/RAG Tier 1-2; `MAD=0` e timing sub-ms in `TASK-023`. |
| **Auditor 03** | `03-tasks-024-to-029.md` | `TASK-024..029`, Flow `4A/4B/4C`, `M05`, `src/physics/*` | `[CRITICO]` Violazione `ADR-01` Thin Client; duplicazione divergente tra `useVbtAnalysis.ts` e `physics-engine.ts`/`src/parser/*`; `BleContext` parsa lattato come HR; nessuna libreria CV/Pose o `.pptx`/`.docx`; gap omografia 2D. |
| **Auditor 04** | `04-tasks-030-to-038.md` | `TASK-030..038`, Flow `5A/5B/5C`, `6A/6B/6C`, `NUT-1A/2B/3C` | `[CRITICO]` `MedicalSecretRlsFilter.ts` client-side espone dati GDPR Art. 9; `LegalRoleGatekeeper.tsx` aggirabile via `localStorage`; API fittizia `wetestyoutrust.com`; `0` DOI in `sources.ts`; moduli orfani `ex-#12` ROM/VAS ed ETL Silo 3 (`ex-#18`). |
| **Auditor 05** | `05-tasks-039-to-045-and-dag.md` | `TASK-039..045`, DAG completo 45 task, Companion `#19..#22`, PWA | `[CRITICO]` Anti-pattern Big-Bang in `TASK-043` (7 task fuori dalla chiusura transitiva); `sw.js` `v127` vs `public/sw.js` `v121`; `companion_movely`/`companion_together` mal configurati in `tier.ts`; profondita DAG 12 riducibile a 6-7 (5 Wave / 6 livelli effettivi). |
| **Auditor 06** | `06-app-architecture-routing-state.md` | `src/main.tsx`, `src/App.tsx`, Context, Storage, CSS, `dist/` | `[CRITICO]` `50/154` file `src/` non montati da `main.tsx`; Tier 1 accede a `#rag`, `#analisi` ed export `.xlsx`; 4 storage divergenti; header overlap sotto `1024px`, `bottom-nav` overflow, `6/6` modali attive prive di focus trap; icone `.png` in realta JPEG. |
| **Auditor 07** | `07-app-engines-data-tests.md` | `src/physics/*`, `src/logic/*`, `src/parser/*`, `src/rag/*`, `src/data/*`, `test_check.py` | `[CRITICO]` **`py test_check.py` FALLISCE allo step `[8/17]`** (`metrology-guard.test.ts:264`: `'2.450 N'` vs `'2450 N'`); 0 unit test TS sui motori; bug `n=3` `NaN` in Pearson, `f0` kg/N, `calculateRSI`, XSS in `pdf-exporter.ts`, `328` vs `296` esercizi. |
| **Auditor 08** | `08-live-ui-ux-browser-audit.md` | Browser live `http://127.0.0.1:5173/` (`1280x800` e `390x844`) | `[CRITICO]` Conferma live di assenza gating Tier 1, footer statico `TierBadgeSwitcher`, `ContextSelectorDropdown` scollegato dalle viste, `BleStatusPill` non reattivo, overflow `.bottom-nav` a `415.26px` (`"Prefe..."`), `<main>` annidati, popover trasparenti. |

> [!CAUTION]
> **Blocco Immediato di Rilascio & Sviluppo Feature (`P0`):** Lo stato corrente del codebase fallisce la validazione automatica (`py test_check.py` esce con `exit code 1` allo step `[8/17]`), disattiva tutte le esclusioni patologiche nel generatore schede (`src/logic/periodization.ts:397`), espone `Tier 3` e `RAG` a utenti `Tier 1` tramite `showNavigation={false}` (`src/App.tsx:249`) e consente auto-elevazione a ruoli clinici in `localStorage` (`DEFAULT_SIMULATOR_ENABLED = true`). Nessuna task `TASK-011..045` puo essere avviata prima di completare la **Fase 0**.

---

### 1.2 Riconciliazione Esatta del Perimetro Task (`IMPLEMENTATION_ROADMAP.md`)

L'analisi testuale e strutturale di `IMPLEMENTATION_ROADMAP.md` (852 righe) confrontata con la storia `git log` e i file di test in `tests/` evidenzia **4 discrepanze documentali esatte**:

1. **Conteggio Ufficiale delle Task (Corpo della Roadmap):**
   - **Totale assoluto nel piano:** **`45` task** (`TASK-001` .. `TASK-045`).
   - **Task completate (`[x]` negli header operativi `### [x] TASK-xxx`):** **`10` task** (`TASK-001` .. `TASK-010`, righe 32-160).
   - **Task aperte (`[ ]` negli header operativi `### [ ] TASK-xxx`):** **`35` task** (`TASK-011` .. `TASK-045`, righe 164-832).
   - **Stato Reale di Implementazione & Cablaggio (Audit `react-ts-reverse-architect`):** **`0` `[VERDE]`**, **`18` `[GIALLO]`** (incluse tutte le 10 task marcate `[x]`, nessuna delle quali risulta pienamente integrata end-to-end in produzione, piu `017`, `021`, `026`, `030`, `033`, `043`, `044`, `045`), **`27` `[ARANCIONE]`**.

2. **Spiegazione Puntuale del Disallineamento nell'Indice TOC (Righe 15-26):**
   - **Riga 16 (TOC):** riporta `TASK-007..TASK-008 [x], TASK-009 [ ]`, contraddicendo direttamente **Riga 112** (`### [x] TASK-009: Standard 4-State UI Infrastructure`) e la riga **851** dello Sprint Log (commit `ae92dbc`).
   - **Riga 17 (TOC):** riporta `TASK-010..TASK-013 [ ]`, contraddicendo direttamente **Riga 133** (`### [x] TASK-010: Home Dashboard & Control Room Cockpit`) e la riga **852** dello Sprint Log (commit `95cd7e7`).
   - **Sbilanciamento numerico risultante nell'Indice:** sommando gli intervalli dell'Indice TOC si ottengono **`8` `[x]`** (`TASK-001`..`TASK-008`) e **`37` `[ ]`** (`TASK-009`..`TASK-045` = `37` task), dove l'intervallo `TASK-010`..`TASK-045` citato tra i blocchi aperti vale **`36` task** (`TASK-010` incluso), anziche le **`35` task** realmente aperte (`TASK-011`..`TASK-045`).
   - **Causa radice verificata in `git log`:** i commit `77da638` (`TASK-009`) e `1c1e3c4` (`TASK-010`) hanno aggiornato le intestazioni `### [x]` nel corpo del documento e la tabella Sprint Log a fine file, ma hanno omesso di aggiornare le righe 16-17 dell'Indice.

3. **Discrepanza File Test in `TASK-009` (`IMPLEMENTATION_ROADMAP.md:127`):**
   - La riga 127 (`TASK-009`, Criteri di Accettazione & Collaudo) prescrive `Test suite in tests/layout-shell.test.ts`.
   - In realta `tests/layout-shell.test.ts` (righe 1-6) verifica `TASK-007` (`GlobalHeader`, `ContextSelectorDropdown`, `TierBadgeSwitcher`, `BleStatusPill`), mentre la suite effettiva di `TASK-009` e **`tests/ui-states.test.ts`**, come riportato correttamente nello Sprint Log alla riga 851.

4. **Discrepanza Commit Hash e Stato nello Sprint Log (`IMPLEMENTATION_ROADMAP.md:848-850` e `832`):**
   - **Riga 849 (`TASK-008`):** attribuisce `TASK-008` al commit **`faece7b`** (che corrisponde invece al Consolidation & Bugfix Sprint `TASK-001..007` della riga 848), mentre in `git log` il commit effettivo di `TASK-008` e **`27fb205`** (`feat(layout): implement TASK-008 adaptive multi-tier navigation bars`).
   - **Riga 850 (`RE-ARCHITECT`):** riporta ancora `*In Corso*`, sebbene il refactoring su 45 task sia gia stato chiuso dal commit **`acb739c`**.
   - **Asimmetria di template e conteggio suite:** `TASK-001..008` non includono i campi strutturati introdotti con `acb739c` (`Dipendenze`, `Riferimenti Architetturali`, `Vincoli di Sicurezza & Isolamento`), e `TASK-045:832` cita *"tutte le 14+ suite di `py test_check.py`"*, dato superato rispetto ai **`17` step** correnti (`[1/17]..[17/17]`: 8 verifiche statiche + 9 suite `.test.ts`).

| Fonte in `IMPLEMENTATION_ROADMAP.md` | Totale | Completate `[x]` | Aperte `[ ]` | Anomalia Rilevata |
| :--- | :---: | :---: | :---: | :--- |
| **Indice TOC (righe 15-26)** | 45 | 8 (`TASK-001..008`) | 37 (`TASK-009..045`, di cui `TASK-010..045` = **36**) | Righe 16-17 non aggiornate dopo chiusura di `TASK-009` e `TASK-010`. |
| **Intestazioni Corpo (righe 32-832)** | 45 | 10 (`TASK-001..010`) | 35 (`TASK-011..045`) | Fonte coerente sul numero di task, ma `TASK-008` e `TASK-010` risultano orfane in `src/App.tsx`; riga 127 cita `layout-shell.test.ts` invece di `ui-states.test.ts`. |
| **Sprint Log (righe 838-852)** | - | `TASK-001..010` tracciati | - | Riga 849 attribuisce `TASK-008` a `faece7b` invece di `27fb205`; riga 850 resta `*In Corso*` invece di `acb739c`. |

---

### 1.3 Tabella Riepilogativa delle Criticita per Severita

La sintesi seguente consolida tutte le criticita verificate nei dossier Wave 1 (`01`..`08`), raggruppate per livello di severita sul sistema attuale (AS-IS) e sul piano implementativo immediato.

| Severita | ID | Area | Criticita Verificata (Evidenza Diretta) |
| :---: | :--- | :--- | :--- |
| `[CRITICO]` | **CRIT-01** | Shell & Feature Wiring (`src/App.tsx`) | `src/App.tsx:249` imposta `showNavigation={false}` disattivando `SidebarNav`, `BottomNav` e `TierUpgradeModal` (`TASK-008`). `ControlRoomView` (`TASK-010`), `ViewStateContainer` (`TASK-009`), `IndexedDBService` (`TASK-003`), `useAthleteContext` e `useBle` non sono collegati alle 6 viste attive; `50/154` file `src/` sono disconnessi da `src/main.tsx`. |
| `[CRITICO]` | **CRIT-02** | Tier Gating & Auth (`TierContext`, `App.tsx`) | Tier 1 Consumer (default) accede liberamente a `#rag` (`RagView`, riservato a Tier 3), `#analisi` (`AnalysisView` VBT, `canAccessAdvancedBiomechanics: false`) e all'export `.xlsx` (`WorkoutWizardView.tsx:872,1387`, `canExportRawExcel: false`), oltre ad `AddExerciseModal` in `CatalogView`. Manca `AuthContext`/JWT e `DEFAULT_SIMULATOR_ENABLED = true` consente auto-elevazione a `tier3`. |
| `[CRITICO]` | **CRIT-03** | Sicurezza Clinica (`periodization.ts`) | `src/logic/periodization.ts:397` chiama `classifyExercises(allExercises, [])` ignorando tutte le patologie selezionate; `useWorkoutWizard.ts:193-204` non passa `selectedConditions`; riga `583` ripristina `allExercises` se `availablePool` e vuoto. Nessun esercizio controindicato viene escluso dalla scheda generata. |
| `[CRITICO]` | **CRIT-04** | Suite Validazione (`test_check.py`) | **`py test_check.py` fallisce con exit code 1 allo step `[8/17]`** (`tests/metrology-guard.test.ts:264`: `formatForce(2450)` ritorna `'2.450\u202FN'` anziche `'2450\u202FN'` su Node `v20.18.0`), bloccando `[9/17]..[17/17]`. Inoltre 0 unit test TS coprono `src/physics/`, `src/logic/`, `src/parser/`, `src/rag/`, `src/data/`. |
| `[CRITICO]` | **CRIT-05** | Build Vite & PWA (`sw.js`, `public/`, `dist/`) | Divergenza tra root (`sw.js` `v127`, `css/style.css` `137.051 B`) e `public/` (`sw.js` `v121`, `css/style.css` `134.324 B` copiati in `dist/`). `dist/sw.js` non precachea i bundle `/assets/index-*.js` (`2.59 MB`) e `.css`; `dist/index.html:17` sposta `manifest.json` in `/assets/`; `icons/*.png` sono 4 file JPEG `1024x1024` rinominati `.png`. |
| `[CRITICO]` | **CRIT-06** | Violazione `ADR-01` & Privacy GDPR Art. 9 | `0%` offload server-side: VBT OLS/quadratica/IQR/MAD, PAP, `risk-analyzer`, `periodization` e `rag` girano interamente nel bundle client. La Roadmap replica questo anti-pattern su client-side `MedicalSecretRlsFilter.ts` (`TASK-035`), `LegalRoleGatekeeper.tsx` (`TASK-037`), `RoleBasedRagGatekeeper.ts` (`TASK-029`), `RobustZScoreEngine`/`TwoPhaseInjuryRiskModel` (`TASK-023`). |
| `[CRITICO]` | **CRIT-07** | Responsive Mobile (`390x844`) & Dipendenze | Sotto `1024px`, `GlobalHeader` va su 2-3 righe (`100-140px`) coprendo `<main>` (`paddingTop: 64px`); `.bottom-nav` live a 6 tab sborda a `415.26px` tagliando `"Prefe..."`. In `package.json` mancano `three`, `docx`, `jspdf`/`pdf-lib`, `pptxgenjs`, `pdfjs-dist`, `mp4box.js`, librerie CV/Pose e `tsx`, mentre mancano tutti gli asset `.glb`/`.mp4`. |
| `[ALTO]` | **HIGH-01** | Motori Matematici, Unita SI & XSS | `useVbtAnalysis.ts` duplica e diverge da `physics-engine.ts` su 6 punti; `pap-stats-engine.ts` produce `ci95=[NaN,NaN]` per `n=3`; `power-curve.ts` confonde `f0` kg vs N (`9.81x`); `calculateRSI` senza guardia `ms` vs `s` (`1000x`); `medicine-ball-physics.ts` genera `NaN` a `90 deg`; `pdf-exporter.ts` vulnerabile a XSS via `document.write`; `usePAPAnalysis.ts` omette `pooledSD`. |
| `[ALTO]` | **HIGH-02** | Widget Header & State Sync (`App` Live) | `TierBadgeSwitcher` ha footer popover hardcoded (`Max Atleti: 1`) e nessun switcher per `role` o `hasClinicalLicense`; `ContextSelectorDropdown` cambia l'header ma non aggiorna nessuna vista; `BleStatusPill` ha controlli simulatore/connessione non reattivi in UI e parsing lattato errato (`heart_rate`); `onProfileClick` e no-op. |
| `[ALTO]` | **HIGH-03** | Data Layer, Companion & Modali WAI-ARIA | `allExercises` espone `328` esercizi (`296` + `32` `clinical-knee.ts`) ma `test_check.py` valida solo `296`; `sources.ts` ha `0` DOI, `0` flag OA, `0` CEBM/JCR; `companion_movely` e `companion_together` mal configurati in `tier.ts`; `6/6` modali attive prive di focus trap/restore (5 con `role="dialog"` + `Edit Exercise Modal` priva anche di `role="dialog"` ed `Escape`). |
| `[ALTO]` | **HIGH-04** | Architettura DAG & Moduli Orfani | Catene false (`011->012->013->014`, `025->026`, `027->028`, `029->032`, `014->039->041`) portano il percorso critico a profondita `12`; `7` task fuori dalla chiusura di `TASK-043`; assenza task per `AuthContext`, `apiClient`, Physio ROM/VAS (`ex-#12`) ed ETL Silo 3 (`ex-#18`). |
| `[MEDIO]` | **MED-01** | Frammentazione Storage, RAG & Parser | `localStorage` grezzo in `useFavorites.ts` e `data-persistence.ts` + `t7_rag_db` isolato in `vector-store.ts` (`cosineSimilarity` inutilizzata, token `<=2` scartati, `documentName` hardcoded); `file-readers.ts` deduce il delimitatore dalla sola riga `0` e scarta `load <= 0`; `GRAVITY_MPS2` (`9.81`) vs `STANDARD_GRAVITY_MPS2` (`9.80665`). |
| `[MEDIO]` | **MED-02** | Ergonomia UI, Touch Target & Z-Index | Touch target `< 44x44px` su profilo (`36x36`), pill `TIER`/`BLE` (`h=32px`), `ContextSelector` (`h=40px`) e close button modali (`32x32`); popover semitrasparenti; griglie `.vbt-dashboard-grid` e `.rag-dashboard-grid` senza media query mobile; scala `z-index` frammentata; `offline.html` contiene emoji (`U+1F4E1`, `U+1F504`). |
| `[BASSO]` | **LOW-01** | Semantic HTML, Microcopy & Stili Inline | `<main>` annidati in `AnalysisView` e `RagView`; chip `snake_case` grezzi nel Wizard (`arti_superiori`, `post_chirurgiche`, ecc.); `"1 esercizi salvati"` in Preferiti; `physics-engine.ts` contiene emoji in `qualityLabel`; clipping etichette filtro in Catalogo; `142` `style={{}}` in `WorkoutWizardView.tsx`. |

---

## SEZIONE 2 — Audit Approfondito AS-IS dell'Applicazione Attuale, Motori, Data Layer & Live UI/UX

### 2.1 Radiografia Strutturale & Dead-Code (`src/`)

L'analisi statica del grafo `import`/`export` a partire da `src/main.tsx` su tutti i **`154` file `.ts`/`.tsx`** presenti in `src/` (esclusi i test in `tests/`) dimostra una spaccatura netta tra l'infrastruttura di piattaforma costruita in `TASK-003..010` e l'applicazione effettivamente eseguita dal browser:

- **File raggiungibili staticamente da `src/main.tsx`:** **`104` file** (di cui **`3`** resi inattivi a runtime da flag di bypass).
- **File completamente disconnessi da `src/main.tsx` (unmounted):** **`50` file** (di cui **`3`** file barrel importati esclusivamente dalle suite `tests/*.test.ts`).

#### Bypass della Shell e dei Moduli Core in `src/App.tsx`

1. **`src/App.tsx:249` (`showNavigation={false}`):** `T7AppShell` monta `<GlobalNavigationShell showNavigation={false}>`. In `GlobalNavigationShell.tsx` (righe 15-17, 161, 188, 199), `SidebarNav.tsx`, `BottomNav.tsx` e `TierUpgradeModal.tsx` (`TASK-008`) sono importati ma condizionati a `showNavigation && ...`: risultano quindi **importati nel bundle ma mai renderizzati a runtime**. Al loro posto, `src/App.tsx` disegna una barra desktop custom a 6 schede (`TABS` alle righe 51-58: `catalog`, `wizard`, `analysis`, `sources`, `rag`, `favorites`) e una barra mobile legacy `<nav className="bottom-nav">` (righe 304-326).
2. **`ControlRoomView.tsx` (`TASK-010`) completamente orfana:** i moduli in `src/features/home/` (`ControlRoomView.tsx`, `DailyWorkoutCard.tsx`, `CertifiedT7CardsHistory.tsx`, `MicrocycleCalendarWidget.tsx`, `TeamHealthAlertsBanner.tsx`, `home-mock-data.ts`) hanno **zero import in `src/App.tsx`** o in qualunque altra parte di `src/` (referenziati solo da `tests/home-control-room.test.ts`). L'applicazione atterra su `DEFAULT_ACTIVE_TAB = 'catalog'` (`src/App.tsx:39`).
3. **`ViewStateContainer` (`TASK-009`) disconnesso dalle 6 viste attive:** `ViewStateContainer.tsx`, `EmptyState.tsx`, `LoadingSkeleton.tsx`, `ErrorFallback.tsx` e `ui-state-utils.ts` (`src/components/common/*`) sono importati **esclusivamente** da `ControlRoomView.tsx` (orfano) e da `tests/ui-states.test.ts`. Nessuna delle 6 viste montate (`CatalogView`, `ProgrammingView`, `AnalysisView`, `SourcesView`, `RagView`, `FavoritesView`) implementa lo standard a 4 stati di `TASK-009`. (Unico componente di `common/` attivo in runtime e `ErrorBoundary.tsx`, montato in `src/main.tsx:26`).

```mermaid
flowchart TD
    MAIN["src/main.tsx"] --> ERR["ErrorBoundary (attivo)"]
    MAIN --> APP["src/App.tsx (attivo)"]
    APP --> SHELL["GlobalNavigationShell (showNavigation = false)"]
    SHELL --> HDR["GlobalHeader + Switcher/Context/BLE (attivo)"]
    SHELL -. "bloccato da showNavigation=false" .-> NAV8["SidebarNav + BottomNav + TierUpgradeModal (TASK-008)"]
    APP --> TABS["6 Tab Custom: catalog, wizard, analysis, sources, rag, favorites"]
    TABS --> FEAT["6 Viste Attive (no useTier, no useAthleteContext, no useBle, no ViewStateContainer)"]
    APP -. "0 import" .-> HOME["ControlRoomView (TASK-010, orfano)"]
    HOME --> UI4["ViewStateContainer / 4-State UI (TASK-009, orfano)"]
    APP -. "0 import" .-> IDB["IndexedDBService + SyncQueueService (TASK-003, orfano)"]
    TABS -. "duplicato inline in useVbtAnalysis.ts" .-> PHYS["src/physics/* (8) + src/parser/* (7) + PAPAnalysisView (orfani)"]
```

#### Censimento Esatto `src/components/*` vs `src/features/*`

L'audit diretto degli import smentisce l'assunzione che tutte le directory storiche in `src/components/` siano codice morto:

- **Sotto-alberi `src/components/*` ATTIVAMENTE MONTATI in produzione:**
  - `src/components/exercises/AddExerciseModal.tsx` (`446` righe, montato da `src/features/catalog/CatalogView.tsx:18`).
  - `src/components/exercises/ExerciseSwapModal.tsx` (`280` righe, montato da `src/components/wizard/WorkoutWizardView.tsx:21`).
  - L'intera cartella `src/components/wizard/` montata da `src/features/programming/ProgrammingView.tsx:15` (che funge da semplice wrapper di 24 righe): `WorkoutWizardView.tsx` (`1460` righe), `ExerciseContextMenu.tsx` (`477` righe), `ProgramActionsBar.tsx` (`130` righe), `ProgramPrintDossier.tsx` (`278` righe), `ProgramRationaleSection.tsx` (`277` righe), `ProgramTimelineTable.tsx` (`164` righe).
- **File ORFANI in `src/components/*` (non raggiungibili da `src/main.tsx`):**
  - **7 stub di re-export legacy (7-10 righe ciascuno):** `src/components/analysis/DataAnalysisView.tsx`, `src/components/exercises/ExerciseCard.tsx`, `src/components/exercises/ExerciseCatalogView.tsx`, `src/components/favorites/FavoritesView.tsx`, `src/components/rag/RAGKnowledgeView.tsx`, `src/components/sources/ScientificSourcesView.tsx`, `src/components/vbt/VBTAnalysisView.tsx`.
  - **1 modale duplicata:** `src/components/exercises/ExerciseDetailModal.tsx` (`433` righe), duplicato orfano di `src/features/catalog/ExerciseBiomechanicsModal.tsx` (`416` righe, attivo).
  - **1 intera feature persa:** `src/components/pap/PAPAnalysisView.tsx` (`556` righe), suite di valutazione salto verticale / PAP / t-Student / MDC 95% completamente scollegata da `App.tsx` e `AnalysisView.tsx`.
- **Altri moduli orfani (`src/`):** `src/services/storage/*` (`6` file), `src/hooks/{usePAPAnalysis,useRAGKnowledge,useVBTAnalysis}.ts` (`3` hook legacy), `src/physics/*` (`8` file), `src/parser/*` (`7` file), `src/rag/{index,rag-worker}.ts` (`2` file; `useRag.ts` importa direttamente `vector-store.ts`, `chunker.ts` e `document-parser.ts` senza Web Worker), `src/data/index.ts`, `src/utils/index.ts`.
- **Nessuna duplicazione nei barrel di `src/features/programming/`:** `excelExporter.ts` (`7` righe), `pdfExporter.ts` (`7` righe) e `useProgramming.ts` (`8` righe) sono puri re-export verso `src/logic/excel-exporter.ts`, `src/logic/pdf-exporter.ts` e `src/hooks/useWorkoutWizard.ts`.

---

### 2.2 Stato Globale, Storage, Sicurezza Client & Tier Gating

#### Mancato Cablaggio dei Context (`useTier`, `useAthleteContext`, `useBle`) nelle Viste Attive

Tutte e **6 le viste montate in `src/App.tsx`** (`CatalogView`, `ProgrammingView`/`WorkoutWizardView`, `AnalysisView`, `SourcesView`, `RagView`, `FavoritesView`) hanno **zero import** di `useTier()`, `useAthleteContext()`, `useBle()`, `ViewStateContainer` e `indexedDBService`.

| Modulo / Vista | Montato in `App.tsx` | `useTier()` | `useAthleteContext()` | `useBle()` | `ViewStateContainer` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `GlobalHeader` + widget figli | SI | SI | SI | SI | NO |
| `ControlRoomView` (`TASK-010`) | **NO** | SI | SI | NO | SI |
| `CatalogView` (`features/catalog`) | SI | **NO** | **NO** | **NO** | **NO** |
| `ProgrammingView` + `WorkoutWizardView` | SI | **NO** | **NO** | **NO** | **NO** |
| `AnalysisView` (`features/analysis`) | SI | **NO** | **NO** | **NO** | **NO** |
| `SourcesView` (`features/sources`) | SI | **NO** | **NO** | **NO** | **NO** |
| `RagView` (`features/rag`) | SI | **NO** | **NO** | **NO** | **NO** |
| `FavoritesView` (`features/favorites`) | SI | **NO** | **NO** | **NO** | **NO** |

**Effetto verificato a runtime:** selezionando un atleta o una squadra in `ContextSelectorDropdown` (es. passando da `Marco Rossi` a `Luca Bianchi` o `Alessandro Esposito` in stato `rehab`), l'header si aggiorna ma nessuna vista reagisce: `useVbtAnalysis.ts:97` mantiene uno stato isolato hardcoded `'Mario Rossi'`, `useWorkoutWizard.ts:66` mantiene `'Atleta Esempio'`, e `CatalogView`/`FavoritesView` ignorano lo stato clinico/RTP dell'atleta attivo.

> [!WARNING]
> **Esposizione Funzionale Live & Privilege Escalation:** Nell'app live attuale, un utente `TIER 1 • CONSUMER` accede senza restrizioni a `#rag`, alla dashboard VBT completa (`#analisi`), all'export `.xlsx` e alla creazione esercizi custom; allo stesso tempo, `DEFAULT_SIMULATOR_ENABLED = true` in `TierContext.tsx:43` consente a chiunque di impostare `t7_simulated_tier = 'tier3'` e `t7_simulated_role = 'clinical_nutritionist'` via `localStorage`.

#### Frammentazione dello Storage e Persistenza

Nel codice attivo coesistono **4 meccanismi di persistenza scollegati** e privi di isolamento multi-utente (`userId`/`clubId`/`siloPartition`):

1. **`IndexedDBService` (`TASK-003`, `src/services/storage/indexeddb.ts`):** gestisce il DB `t7_workout_offline_db` con 4 store (`workout_sessions`, `study_notes`, `favorites_cache`, `offline_queue`), fallback `InMemoryStorageEngine` e `SyncQueueService` (`sync-queue.ts`). Tuttavia e **completamente inutilizzato in produzione** (`0` consumer fuori da `services/storage/` e `tests/storage-engine.test.ts`), `SyncQueueService` non possiede alcun worker di trasporto HTTP (`flush()`/`processQueue()`) ne listener `online`/Background Sync, i payload restano in chiaro senza cifratura WebCrypto a riposo, e su iOS Safari non viene invocato `navigator.storage.persist()` (rischio eviction a 7 giorni).
2. **`localStorage` via `storage-safe.ts` nei Context:** `TierContext.tsx` (`t7_simulated_tier`, `t7_simulated_role`, `t7_simulated_clinical_license`), `AthleteContext.tsx` (`t7_active_context`, privo di prefisso `userId`/`tenantId`) e `BleContext.tsx` (`t7_ble_simulator_active`).
3. **`window.localStorage` diretto:**
   - `src/hooks/useFavorites.ts`: legge e scrive direttamente `t7_favorites` e `t7_custom_exercises`, sincronizzandosi con un custom event DOM `t7-favorites-updated` invece di usare `STORE_FAVORITES_CACHE` di `IndexedDBService`.
   - `src/logic/data-persistence.ts`: usa 6 chiavi (`t7_current_program`, `t7_prog_params`, `t7_temp_pathologies`, `t7_favorites`, `t7_custom_exercises`, `t7_last_export`); usato in `WorkoutWizardView.tsx` solo per export/import JSON (`restoreFromFile` alla riga 136 fa cast diretto senza validazione schema runtime), mentre `useWorkoutWizard.ts` mantiene i parametri in `useState` volatile.
4. **IndexedDB parallelo autonomo in `src/rag/vector-store.ts`:** apre un secondo database `t7_rag_db` (`documents`, `chunks`) bypassando `IndexedDBService`, privo di handler `onblocked`/`onversionchange` e privo di partizionamento multi-tenant (`siloPartition`/`clubId`). Inoltre `ErrorBoundary.tsx:61-62` esegue `localStorage.clear(); sessionStorage.clear();` in caso di crash hard-reset, lasciando intatto `t7_rag_db`.

#### Leak Gravi di Tier Gating, RBAC e Bug dei Widget dell'Header

- **Assenza totale di Feature Gating per `tier1` (Consumer, default in `TierContext.tsx:40`):**
  - **Accesso a `#rag` (`RagView`):** `src/types/tier.ts:86-123` abilita `'rag'` **esclusivamente** in `TIER3_ALLOWED_MODULES`, ma `src/App.tsx:56,80-83,299` lascia il tab `RAG`, gli hash `#rag`/`#chat`/`#ai` e il componente `<RagView />` sempre accessibili in Tier 1.
  - **Accesso a `#analisi` (`AnalysisView`):** `src/types/tier.ts:130` imposta `canAccessAdvancedBiomechanics: false` per Tier 1 (contraddetto internamente dalla riga `91` che include `'analysis'` in `TIER1_ALLOWED_MODULES`), ma `App.tsx:297` monta l'intera dashboard VBT F-V / 1RM / Bryan Mann / import `.xlsx` per qualsiasi utente Tier 1.
  - **Export `.xlsx` sbloccato:** `src/types/tier.ts:129` e `TierContext.tsx:253` impostano `canExportRawExcel: false` per `tier1` e per `role === 'athlete'`, ma `WorkoutWizardView.tsx:872,1387` e `ProgramActionsBar.tsx:72-85` invocano `downloadProgramSpreadsheet` senza mai interrogare `useTier().canExportExcel`.
  - **Creazione Esercizi e Wizard Avanzato in Tier 1:** `CatalogView.tsx:48,123,271-278` espone `AddExerciseModal` senza verificare `!isTier1`; `ProgrammingView.tsx:21` espone `WorkoutWizardView` completo (anamnesi 119 patologie + macrociclo) in Tier 1.
  - **Simulatore aperto e Auth assente:** `DEFAULT_SIMULATOR_ENABLED = true` (`TierContext.tsx:43`) e `<TierProvider>` montato senza `simulatorEnabled={false}` (`App.tsx:340`) consentono di sbloccare `tier3` dal popover o da `localStorage`. Manca un `AuthContext` reale con sessione JWT.
  - **Disallineamento `AppModuleId` & Companion:** `CANONICAL_MODULES` (`navigation-config.tsx:66-134`) ha `7` voci (dove `'community'` accorpa `'Fonti Scientifiche & AI Studio'` con `requiredTier: 'tier2'`, bloccando Fonti Open Access Tier 1 ed escludendo `rag`, `roster`, `calendar`, `inbox`, `onboarding`); inoltre `src/types/tier.ts:86-123` confina `companion_movely` a Tier 3 ed esclude `companion_together` da Tier 1, contraddicendo `#19` `FLOW-M1` e `#20` `FLOW-TS1`.

- **Bug reali verificati sui widget del `GlobalHeader`:**
  1. **`TierBadgeSwitcher`:** in `TierContext.tsx:383`, passando a `tier3` il ruolo rimane bloccato su `'athlete'` (`normalizeRoleForTier('tier3', 'athlete')`). Non esiste alcun selettore UI per `setRole` o `setHasClinicalLicense`: di conseguenza `TeamHealthAlertsBanner` (e ogni vista clinica/coach) e irraggiungibile nell'app live. Inoltre `resolveDataSilo` (`TierContext.tsx:226-236`) restituisce `silo1_consumer` anche per Tier 2 (manca `'silo1_pro'` in `DataSiloPartition`), e nel browser live il footer del popover `TierBadgeSwitcher` resta staticamente bloccato su `Max Atleti: 1`, `Export Excel: Bloccato`, `Bunker KMS: No`, `Partizione: silo1_consumer` anche dopo aver commutato su `TIER 2` o `TIER 3`.
  2. **`ContextSelectorDropdown`:** in `TIER 1 • CONSUMER` resta abilitato (`disabled: false`) e continua a mostrare la tab `"Squadre (0)"` (`ContextSelectorDropdown.tsx:547-590`) pur con `enforceSingleAthlete={true}`. In Tier 2/3 il cambio atleta non propaga alle viste e il badge `T7-PRO` va a capo sul nome lungo `Alessandro Esposito`.
  3. **`BleStatusPill`:** `BleStatusPill.tsx:80-95` non legge `connectionError` ne `isBleAllowedForTier` da `useBle()`. In browser live, cliccando `Connetti` su `Vitruve Encoder (Simulated)`, `Avvia Simulatore 10 Hz` o `Genera Ripetizione VBT Mock` all'interno del popover `Telemetria Hardware`, non avviene alcun cambiamento reattivo nella UI (`Nessun sensore connesso` persiste). Nel codice di `BleContext.tsx:318-339`, `classifyNativeDevice` determina `isT7Proprietary` controllando se `nativeDevice.name` contiene `'t7'` (facilmente spoofabile), mentre `GATT_T7_LACTATE_SENSOR_SERVICE_UUID` (`linee 220-223`) e mappato a `parserKind: 'heart_rate'` invece di emettere `LactateAnalyzerTelemetryFrame`; su iOS/iPadOS Safari PWA `navigator.bluetooth` e `undefined`.
  4. **Pulsante Profilo:** `src/App.tsx:249` non passa `onProfileClick` a `GlobalNavigationShell`, quindi il pulsante profilo (`GlobalHeader.tsx:166-210`) esegue `DEFAULT_PROFILE_CLICK` (no-op silenzioso verificato anche in browser live).

---

### 2.3 Analisi Live UI/UX, Responsivita Mobile (`390x844`) & Accessibilita

L'ispezione in browser reale su **`http://127.0.0.1:5173/`** (desktop `1280x800` e mobile `390x844`, `0` errori console registrati) combinata con l'analisi statica di `css/style.css` e dei componenti JSX ha verificato le seguenti anomalie:

#### Riscontri Desktop (`1280x800`) e Walkthrough delle 6 Schede
- **Landing & Allineamento Header:** aprendo `/` l'app non reindirizza a `#home` ne monta la Control Room (`TASK-010`), restando su `Catalogo` (`328` esercizi, `Pagina 1 di 28`). `GlobalHeader` (`1274.4 x 64px`) e la sub-nav desktop (`697.19 x 45.6px` a `y: 74.4`) si allineano su una riga senza sovrapposizioni.
- **Funzionalita e Difetti per Scheda:**
  - `Catalogo` (`#catalogo`): ricerca (`"Jump"` -> `27` esercizi), filtro muscolare (`"Quadricipiti"` -> `61`), `Reset` (`328`), toggle preferiti e modale `ExerciseBiomechanicsModal` funzionano senza `undefined`/`NaN`; tuttavia i controlli filtro troncano le stringhe (`"Tutta Attrezzat..."`, placeholder `"Cerca per nome o pattern motoric"`).
  - `Programmazione` (`#programmazione`): visualizza la scheda dimostrativa (`DUP`, `12 Settimane`, `Rischio: LOW`, RAG score `0.9420`, 6 fasi, 6 card PubMed), ma nel Wizard (`+ Nuova Scheda`) i chip delle patologie mostrano le chiavi tecniche `snake_case` grezze (`colonna`, `arti_superiori`, `altri_distretti`, `arti_inferiori`, `sistemiche`, `reumatologiche`, `neurologiche`, `post_chirurgiche`, `speciali`).
  - `Data Analisi` (`#analisi`): mostra `Profilo Carico-Velocità — Mario Rossi [Squat]` (`40..100 kg`, `1RM: 119.4 kg`, `F0: 1497 N`, `Pmax: 517 W`, `R²: 1.000`, tabella Bryan Mann); presenta nome atleta hardcoded incoerente con l'header, assenza totale di UI PAP e **un elemento `<main>` annidato** dentro il `<main>` di `GlobalNavigationShell`.
  - `Libreria Fonti` (`#fonti`): `322` paper su `18` pagine, 13 chip categoria, modale `PaperDetailModal` funzionante (`Escape` e bottone chiusura).
  - `RAG` (`#rag`): empty state `Documenti Attivi (0) · IndexedDB Attivo`, dropzone multi-formato, quick-query chip; contiene anch'essa **un `<main>` annidato** dentro il `<main>` esterno.
  - `Preferiti` (`#preferiti`): toggle aggiungi/rimuovi funzionante ma con errore grammaticale singolare/plurale (**`"1 esercizi salvati"`**).

#### Responsivita Mobile (`390x844`) & Layout CSS
1. **`[CRITICO]` Header Overlap su `<main>` sotto `1024px`:** `GlobalHeader.tsx:79-101` applica `flexWrap: 'wrap'` sotto `1024px` (in `css/style.css:5478`, `flex-wrap: nowrap !important` vale solo da `@media (min-width: 1024px)`). Su `390x844` l'header si dispone su 2 righe (`384.8 x 100.55px` su landing mobile, e fino a `108-140px` con nome/badge su 3 righe), mentre `GlobalNavigationShell.tsx:26,176` assegna a `<main>` un `paddingTop` fisso di `calc(64px + env(safe-area-inset-top, 0px))`, causando la sovrapposizione dell'header fisso sui contenuti superiori delle pagine.
2. **`[ALTO]` / `[CRITICO]` Overflow Orizzontale `.bottom-nav` a 6 Tab (`415.26px > 390px`):** poiche `BottomNav.tsx` (`TASK-008`, 5 tab + "Altro") e disabilitato, `App.tsx:304-326` monta `<nav className="bottom-nav">` (`384.8 x 75.6px` a `y: 768.4`) con tutte le 6 schede. In `css/style.css:3876-3925` mancano `overflow-x: auto`, `flex: 1`, `min-width: 0` e `text-overflow: ellipsis`: nel browser reale su `390x844` i 6 pulsanti si estendono fino a **`415.26px`**, troncando il 6o tab `Preferiti` a destra come **`"Prefe..."`** (`x: 350.11`, larghezza `65.15px`), mentre `"Data Analisi"` e `"Libreria Fonti"` vanno a capo su 2 righe (`height: 62px` contro `49.2px` degli altri tab).
3. **`[ALTO]` Griglie 2-Colonne e Catalogo senza Breakpoint Mobile:** `AnalysisView.tsx:97-103` (`.vbt-dashboard-grid`, `minmax(300px, 380px) 1fr`) e `RagView.tsx:151-156` (`.rag-dashboard-grid`, `minmax(300px, 360px) 1fr`) applicano griglie inline le cui classi CSS non esistono affatto in `css/style.css` (nemmeno sotto `@media (max-width: 768px)`), forzando layout a 2 colonne su mobile. Analogo overflow sotto `~388px` deriva da `gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))'` inline in `CatalogView.tsx:134` e `FavoritesView.tsx:204`.
4. **`[MEDIO]` Touch Target `< 44x44px`:** risultano sotto la soglia ergonomica minima di `44x44px`: pulsante Profilo (`36 x 36px`), `TierBadgeSwitcher` (`159.18 x 32px`), `BleStatusPill` (`76.76 x 32px`), `ContextSelectorDropdown` (`minHeight: 40px`), i pulsanti di chiusura (`32 x 32px`) nelle modali montate (`AddExerciseModal`, `ExerciseSwapModal`, `ExerciseBiomechanicsModal`, `PaperDetailModal`, `ExerciseContextMenu`) e il pulsante `Salva` in modale mobile (`83.1 x 32px`).
5. **`[MEDIO]` Trasparenza Eccessiva Popover & Token/Stili Frammentati:** i popover di `TierBadgeSwitcher`, `ContextSelectorDropdown` e `BleStatusPill` hanno background semitrasparente che lascia trasparire il testo della sub-nav sottostante. Si rilevano inoltre proliferazione di stili inline (`142` `style={{` in `WorkoutWizardView.tsx`, `53` in `ExerciseBiomechanicsModal.tsx`, `48` in `ManualInputForm.tsx`, `47` in `RagView.tsx`, `44` in `MultiParamFilterBar.tsx`, `40` in `AnalysisView.tsx`, `39` in `ProgramRationaleSection.tsx`, `38` in `StructuredAnswerCard.tsx`, `35` in `BryanMannZonesTable.tsx`, `33` in `SourcesView.tsx`), incoerenza dei token Dark Cockpit (`--bg-body: #080c16` in `css/style.css:5` vs `#0b0e14` in `index.html:35`/`GlobalNavigationShell.tsx:23`/`ErrorBoundary.tsx:74`/`RagView.tsx:183` vs `#0b1329` in `AddExerciseModal.tsx:197`/`ExerciseSwapModal.tsx:104`), e 5 classi contenitore fantasma non definite in `css/style.css` (`.analysis-view-container`, `.rag-view-container`, `.sources-view-container`, `.favorites-view-container`, `.exercise-catalog-container`).

#### Accessibilita Modali (`6/6` Modali Attive Prive di Focus Trap)

Delle **7** modali censite nel codebase, `TierUpgradeModal` (`TASK-008`, l'unica WAI-ARIA completa) non e montata in produzione; delle **6** modali attivamente montate a runtime, **`5` dichiarano `role="dialog"` senza focus trap/restore** e **`1` (`Edit Exercise Modal`) e priva anche di `role="dialog"` ed `Escape`**:

| Modale | Montata Live | `role="dialog"` & `aria-modal` | `Escape` | Focus Trap & Restore | `aria-labelledby` / Close `aria-label` | Body Scroll Lock |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `TierUpgradeModal` (`TASK-008`) | **NO** | SI (`:182-183`) | SI (`:85`) | SI (`:73,91-108,115`) | SI | SI (`:78`) |
| `ExerciseBiomechanicsModal` | SI | SI (`:76-77`) | SI (`:49`) | **NO** | SI | SI (`:59`) |
| `PaperDetailModal` | SI | SI (`:46-47`) | SI (`:26`) | **NO** | Parziale (no `aria-labelledby`) | SI (`:34`) |
| `AddExerciseModal` | SI | SI (`:175-176`) | SI (`:83`) | **NO** | **NO** (close `"X"` senza `aria-label`) | SI (`:91`) |
| `ExerciseSwapModal` | SI | SI (`:82-83`) | SI (`:34`) | **NO** | **NO** (close `"X"` senza `aria-label`) | SI (`:42`) |
| Info RAG Modal (`RagView.tsx:453-536`) | SI | SI (`:455-456`) | **NO** | **NO** | **NO** | **NO** |
| Edit Exercise Modal (`ExerciseContextMenu.tsx:218-476`) | SI | **NO** | **NO** | **NO** | **NO** (close `U+2715` senza `aria-label`) | **NO** |

**Nota metodologica (Vincolo Runtime):** durante la fase di audit browser/UI non e stato possibile eseguire la CLI della skill `modern-web-guidance` (`npx -y modern-web-guidance@latest`) a causa del vincolo runtime dell'ambiente di esecuzione (`Node v20.18.0 < v22` richiesto dal tool). Tutte le verifiche UI/UX sono pertanto basate sull'ispezione diretta via browser live e sull'audit statico del codice sorgente e del CSS.

---

### 2.4 Motori Matematici, Scienze Motorie, Data Layer, PWA & Suite di Validazione

#### Bug Critici di Sicurezza Clinica nella Periodizzazione (`src/logic/`)
- **`src/logic/periodization.ts:397`:** `generateWorkoutProgram(params, riskProfile)` invoca `classifyExercises(allExercises, [])` passando un **array vuoto `[]`** invece delle patologie selezionate (e `useWorkoutWizard.ts:193-204` non inoltra nemmeno `selectedConditions` a `generateWorkoutProgram`). Di conseguenza **nessuna esclusione o adattamento patologico viene applicato** alle schede generate. Inoltre alla riga `583`, `availableExercises: availablePool.length > 0 ? availablePool : allExercises` reinserisce l'intero catalogo (inclusi gli esercizi controindicati) qualora `availablePool` risulti vuoto.
- **Durata Macrociclo Ignorata (`periodization.ts:414-535`):** `phaseConfigs` costruisce sempre 6 fasi fisse la cui somma e `3+1+3+1+3+1 = 12` settimane, ignorando `params.weeks` (`4`, `8` o `24`) nella generazione delle fasi (salvato solo come metadato alla riga `609`) e senza applicare riduzioni esplicite `-40%` nei microcicli di scarico.
- **Hardcoding Clinico sul Ginocchio (`src/logic/session-builder.ts:54-167, 278-280`):** per qualsiasi profilo clinico non atleta (`isClinical && patientType !== 'Atleta'`), `buildWorkoutSession` richiama `buildClinicalKneeExercises` indipendentemente dalla patologia reale (es. spalla o colonna) e utilizza solo **9 ID hardcoded** (`cli_01..cli_06`, `cli_08..cli_10`), ignorando gli altri 23 esercizi clinici. Alle righe `183-185`, `isEquipmentOk` verifica `ex.equipment === 'Corpo Libero'`, escludendo gli 11 esercizi di `clinical-knee.ts` che usano `'A corpo libero'` (e i 34 con `'Attrezzi'`).

#### Bug Matematici, Statistici, Unita SI e Sicurezza Export (`src/physics/*`, `src/features/analysis/*`, `src/logic/*`)
1. **Divergenza VBT tra `useVbtAnalysis.ts` e `physics-engine.ts`:** `src/features/analysis/useVbtAnalysis.ts` (montato in `AnalysisView.tsx`) re-implementa inline OLS e parsing CSV/XLSX ignorando `src/physics/physics-engine.ts` (`1124` righe) e `src/parser/*`: (i) esegue solo regressione lineare ignorando `regressionModel` (`'polynomial'`/`'auto_linear'`) nell'array di dipendenze `useMemo` a riga `475`; (ii) omette filtraggio outlier IQR/MAD; (iii) hardcoda `CONFIDENCE_T_95 = 2.447` (valido solo per `df = 6`) senza fattore leverage; (iv) calcola un `sfvPercent` biomeccanicamente errato `((f0_kg / oneRMVal) - 1) * 100` a riga `364`; (v) usa zone Bryan Mann fisse non adattate all'esercizio; (vi) usa un parser CSV/XLSX fragile.
2. **`src/physics/pap-stats-engine.ts:310,349-353` (`n = 3` -> `NaN`):** `calculatePearsonCorrelation` accetta `xValues.length >= 3`, ma calcola `seZ = 1.0 / Math.sqrt(n - 3)` ottenendo `Infinity` per `n = 3` e quindi `ci95 = [NaN, NaN]` (o `[-1, NaN]`). Inoltre `linearRegression`, `calculatePearsonCorrelation` e `calculatePairedTTest` non filtrano `NaN`/`Infinity` in ingresso; in `src/hooks/usePAPAnalysis.ts:101`, `calculatePotentiationResponse` e chiamata senza `options.pooledSD`, lasciando `cohenD` sempre `undefined`.
3. **`src/physics/power-curve.ts:39,67,81` (`f0` N vs kg):** JSDoc accetta `(N o kg)`, ma il corpo tratta `f0` direttamente come massa `l0` in `kg` (`(currentLoad + bodyMassKg) * GRAVITY_MPS2`). Passare `f0_N` (Newtons) gonfia `optimalLoad` e `pmax` di un fattore **`9.81x`**. Mancano anche guardie `Number.isFinite` su `f0`, `v0`, `bodyMassKg`.
4. **`src/physics/physics-engine.ts` (RSI, `9.81`, Outlier, Emoji):**
   - `GRAVITY_MPS2 = 9.81` (`linea 31`) diverge da `STANDARD_GRAVITY_MPS2 = 9.80665` (`src/types/physics.ts:239`).
   - `calculateRSI` (`linee 907-920`) assume `contactTime` in **secondi**, mentre `test-registry.ts:302` (`unit: 'ms'`, ma `headerAliases` accetta `'tc (s)'` senza conversione) e `pap-benchmark-data.ts:13` usano **millisecondi** (errore di fattore **`1000x`**); inoltre `jumpHeight > 3.0 ? jumpHeight / 100 : jumpHeight` interpreta un salto riabilitativo di `2.8 cm` come `2.8 m` (`100x`), e mancano guardie `isFinite`.
   - `autoSelectRegressionVBT` (`linee 610-637`) applica una doppia passata outlier (`MAD` seguito da `IQR`/`MAD`) falsando `outlierCount`; `estimate1RM` (`linea 689`) inietta `see || 0.01` se `n = 2`; `generateVBTProgression` (`linee 815-847`) non controlla `weeks === Infinity`; le stringhe `qualityLabel` (`linee 393-397, 547-551`) contengono **emoji** in violazione della Regola 01.
5. **`src/physics/medicine-ball-physics.ts:62,79-82,130`:** manca controllo `isFinite` su `mass`/`distance`, e un angolo di rilascio `releaseAngle = 90` (`cosTheta <= 0`) imposta `v0 = 0` causando divisione per zero e `NaN` in `trajectory[i].y`.
6. **`src/logic/pdf-exporter.ts:24-645,664` (XSS & Popup Print):** `buildPrintDossierHtml` interpola direttamente campi utente (`athleteName`, `sport`, `goal`, `notes`, `cleanedCitations`, ecc.) senza `escapeHtml` dentro `printWindow.document.write(html)` (vettore XSS DOM-based) ed esegue doppia chiamata a `window.print()` (`300ms` e `400ms`), inadatta alle PWA iOS standalone e priva di output binario PDF deterministico. (`excel-exporter.ts` rispetta invece la Regola 05 non chiamando `ws.protect()`, ma scrive percentuali e recuperi come stringhe anziche numeri formattati).
7. **Violazione Integrale `ADR-01` / Regola 08:** `0%` delle formule proprietarie (VBT, PAP, RiskAnalyzer, Periodization, Sources Matcher, RAG) e isolato su server Cloud Run; tutto gira in chiaro nel bundle client.

#### Data Layer, Parser e Motore RAG Locale (`src/data/*`, `src/parser/*`, `src/rag/*`)
- **Esercizi (`296` vs `328`):** i 6 file anatomici base sommano esattamente **`296`** esercizi (`41 chest + 51 back + 79 legs + 36 shoulders + 58 arms + 31 core`), ai quali `clinical-knee.ts` aggiunge **`32`** protocolli (`cli_01..cli_32`). `src/data/exercises/index.ts:31-39` esporta gia tutti i **`328`** esercizi in `allExercises` (esposti in `CatalogView`), ma `test_check.py:39-59` controlla solo `296` e non verifica conteggio ne univocita di `clinical-knee.ts`. Inoltre `0/328` esercizi hanno campo `movementPattern`, e `11` esercizi di `clinical-knee.ts` usano `equipment: 'A corpo libero'` invece di `'Corpo Libero'`.
- **Condizioni Cliniche & Fonti (`sources.ts`):** `119` condizioni cliniche uniche verificate (`30 + 23 + 16 + 32 + 18`). `src/data/sources.ts` contiene **`322`** fonti tipizzate come `ScientificSource` (`src/types/rag.ts`, mentre `ScientificPaper` in `src/types/sources.ts` e inutilizzato): presenta **`0` DOI** (`doi_field: 0`, `doi.org: 0`), `321` URL PubMed, **`0` flag Open Access (`isOpenAccess`)**, **`0` campi `CEBM` / `JCR` / `muscleTarget`**, e solo `78/322` record valorizzati in `rules.injuries`. `scientific-sources-matcher.ts:42` si ferma ai primi `6` match in ordine di array senza ranking per evidenza.
- **Motore RAG Locale (`src/rag/*`):** `vector-store.ts:19-33` esporta `cosineSimilarity` ma **non la chiama mai** (`vectorScore: 0`, `embedding: null`): `searchChunksInStore` esegue solo match lessicale lineare scartando tutti i token di lunghezza `<= 2` (eliminando `'sj'`, `'dj'`, `'kg'`) e hardcodando `documentName` a ``Documento ${chunk.documentId}``. `rag-worker.ts` non usa `new Worker` (gira sincrono sul main thread), `document-parser.ts` chiama `file.text()` sui `.pdf` producendo testo binario corrotto, e `useRag.ts:150-205` restituisce risposte template statiche.
- **Parser (`src/parser/*`):** `file-readers.ts:100,129` rileva il delimitatore CSV dalla sola prima riga (`lines[0]`, fallendo se c'e una riga titolo) e scarta righe con `loadVal <= 0` (bloccando salti e bodyweight); `header-mapper.ts:28` rischia collisioni substring su `'w'` in `POWER_KEYWORDS`.

#### Disallineamento PWA & Build Vite (`sw.js`, `public/`, `dist/`, `manifest.json`, `icons/`)

| Risorsa | Root | `public/` | Output `dist/` & Impatto Reale |
| :--- | :--- | :--- | :--- |
| **`sw.js`** | `t7-workout-v127` (`3df6d833af2d`) | `t7-workout-v121` (`2b763870b4da`) | Vite copia `public/sw.js` (`v121`, stantio di 6 versioni) in `dist/sw.js`; `test_check.py:188-200` controlla solo root `sw.js`. |
| **`css/style.css`** | `5563` righe (`137.051 B`) | `5473` righe (`134.324 B`) | `dist/css/style.css` copia la versione stale (`public/`), priva di `2.727 B` per `.t7-bottom-nav`/shell, mentre `/assets/index-Cs7rTDDP.css` (`84.2 KB`) usa root. |
| **Precache Bundle** | `CORE_ASSETS` statico | `CORE_ASSETS` statico | Vite genera un bundle monolitico `/assets/index-Bdll11ga.js` (`2.59 MB`) non presente in `CORE_ASSETS`: crash offline sulle rotte lazy/asset hashati. |
| **`vite-plugin-pwa`** | `^0.20.0` in `package.json:30` | - | Completamente inutilizzata in `vite.config.ts:1-17`; inoltre `sw.js:94-98` cacha HTML senza verificare `if (response.ok)` e manca `.catch()` sul cache-first (`:113-119`). |
| **`manifest.json`** | `1439 B`, `orientation: portrait-primary` | Identico | `dist/index.html:17` punta a `/assets/manifest-B9ZgHYzg.json`: i percorsi relativi (`./index.html`, `./icons/*`) si risolvono sotto `/assets/` (404). |
| **`icons/*.png`** | 4 file identici (`310.143 B`, SHA `9b039f747e4a`) | Identici | Sono tutti file **JPEG 1024x1024 (`ffd8ffe0` JFIF)** rinominati `.png` (in `dist/index.html:20` anche `192x192` punta a `icon-180-C71SlURZ.png`). |
| **`offline.html`** | `2378 B` | Identico | Contiene **emoji vietate dalla Regola 01** (`U+1F4E1` a riga `65`, `U+1F504` a riga `73`) e `theme-color` incoerente (`#1e293b` vs `#080c16` vs `#0b0e14`). |

#### Stato Reale della Suite di Validazione e dei Test (`test_check.py` & `tests/*`)
- **`npm run typecheck`** (`tsc --noEmit`): **[OK]** (exit code 0).
- **`npm run typecheck:tests`** (`tsc -p tsconfig.test.json --noEmit`): **[OK]** (exit code 0).
- **`py test_check.py`: `[CRITICO]` FALLITO (exit code 1) allo step `[8/17]` (`tests/metrology-guard.test.ts:264`):**
  - Errore osservato: `AssertionError [ERR_ASSERTION]: consistent integer force formatting` (`actual: '2.450\u202FN'` vs `expected: '2450\u202FN'`).
  - Causa verificata in `src/utils/number-format.ts:71-76`: `createFixedItFormatter` istanzia `new Intl.NumberFormat('it-IT', { minimumFractionDigits, maximumFractionDigits })` **senza `useGrouping: false`**. Su Node `v20.18.0`, la locale `it-IT` inserisce il separatore delle migliaia `.` anche su numeri a 4 cifre (`2.450`), contraddicendo l'assunzione del commento a riga 178.
  - A causa dell'uscita `sys.exit(1)` fail-fast allo step `[8/17]`, gli step `[9/17]..[17/17]` non vengono eseguiti dalla pipeline; lanciati singolarmente via `npx tsx`, gli 8 test suite rimanenti (`storage-engine`, `tier-context`, `athlete-context`, `ble-context`, `layout-shell`, `navigation-bars`, `ui-states`, `home-control-room`) risultano verdi su mock/render statico (`renderToStaticMarkup`).
- **Debiti strutturali della test suite:**
  1. **`tsx` assente in `package.json`:** `test_check.py:210+` invoca `npx tsx`, ma `tsx` non figura ne in `dependencies` ne in `devDependencies` (dipendenza dalla cache globale/rete di `npx`).
  2. **Contatore delimitatori naive (`test_check.py:25-31`):** `check_delimiters` verifica `count('{') == count('}')`, `count('(') == count(')')`, `count('[') == count(']')` su testo grezzo senza lexer; `125/154` file `src/` contengono delimitatori in stringhe/regex (es. `citation-cleaner.ts:13`), esponendo a falsi positivi e mascherando errori sintattici reali.
  3. **Verifica incompleta:** `test_check.py` non lancia `tsc --noEmit`, `vite build` ne `dependency-cruiser` (gia presente in `package.json:26` ma inutilizzato), e controlla `296` esercizi ignorando i `32` di `clinical-knee.ts`.
  4. **Copertura unit test TS `0%` sui motori core:** su `58` file in `tests/`, `38` sono script legacy `.js` (14 referenziano `../js/` rimosso) e `10` sono artefatti `.html/.py/.d.ts`; solo le `9` suite `.test.ts` testano codice TypeScript (`TASK-002..010`), lasciando con **0 unit test** `src/physics/` (`8` file), `src/logic/` (`10` file), `src/parser/` (`7` file), `src/rag/` (`5` file), `src/data/` (`16` file) e `6/10` hook in `src/hooks/`.

---
## SEZIONE 3 — Falle Sistemiche, Contraddizioni Architetturali e Problemi Trasversali sulle Task

L'analisi incrociata degli 8 dossier di verifica Wave 1 evidenzia sei classi di difetti trasversali che invalidano l'esecuzione lineare della Roadmap attuale. Il problema centrale non risiede nella qualita sintattica del codice TypeScript gia scritto (`npm run typecheck` e `npm run typecheck:tests` passano con `exit code 0`), bensi nella frattura tra l'architettura dichiarata (Thin Client `ADR-01`, segregazione Silos, GDPR Art. 9, Art. 348 c.p., iOS Safari PWA) e il perimetro tecnico effettivamente assegnato alle singole task.

### 3.1 Paradosso `ADR-01` Thin Client vs Algoritmi Client-Side

La Regola 08 (`.agents/rules/08-miro-architecture-blueprint.md:14`) e il `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 2.1, righe 21-25) stabiliscono un vincolo architetturale non negoziabile (`ADR-01`): il frontend React 18 / TypeScript deve operare esclusivamente come **Thin Client** di acquisizione, validazione dimensionale di base e visualizzazione. Formule proprietarie, coefficienti di regressione, soglie di triage clinico, modelli predittivi di infortunio, regole di periodizzazione e pipeline RAG devono risiedere sul Server Cloud Run isolato ("Scatola Nera", `Engine 1..5` in `api-contracts-spec.json`).

L'audit dimostra invece una **violazione integrale dello stato attuale (0% offload server-side)** e una contraddizione ricorrente all'interno delle stesse task pianificate:

| Modulo / Task | File / Simbolo Client-Side Rilevato | Segreto Industriale / Logica Esposta nel Browser | Endpoint Server Previsto (`CAPITOLATO` / `api-contracts-spec.json`) |
| :--- | :--- | :--- | :--- |
| **Codebase esistente** (`src/physics/`) | `physics-engine.ts` (1124 righe), `power-curve.ts`, `medicine-ball-physics.ts`, `pap-stats-engine.ts` (1121 righe), `pap-coach-engine.ts` | Regressione OLS e quadratica 3x3 Cramer, filtri outlier IQR/MAD su residui, criterio ibrido `QUAD_R2_GAIN_THRESHOLD = 0.003`, stima 1RM MVT con CI95% t-Student, soglia squilibrio Samozino (`SFVP_THRESHOLD = 15`), zone Bryan Mann, soglie MDC 95% (`5.4%`, `6.8%`, `8.0%`, `5.50 cm`), equazioni Sayers/Harman, matrice RFD (`13.5` / `12.5 W/kg`, `RSI < 1.60`). | `POST /vbt/calculate-profile` (`Engine 1`, righe 19-140) |
| **Codebase esistente** (`src/logic/`, `src/rag/`) | `risk-analyzer.ts`, `periodization.ts`, `session-builder.ts`, `warmup-cooldown.ts`, `scientific-sources-matcher.ts`, `src/rag/*` | Pesi rischio (`3 / 2 / 1`), soglie `4 / 2`, bonus comorbilita (`+1`), `classifyExercises`, albero periodizzazione 6 fasi (`CLINICAL`/`POLARIZED`/`DUP`/`BLOCK`/`CONJUGATE`), dataset 322 fonti + `rules` in chiaro, chunking (`1000` char, `150` overlap). | `POST /clinical/triage-impact` (`Engine 2`, righe 141-261) + `Engine 4` RAG |
| **`TASK-021`** | `src/logic/anamnestic-triage-engine.ts` | Duplicazione nel client del motore di triage sulle 119 patologie e regole cliniche di esclusione `EXCLUDED`/`ADAPTED`/`AVAILABLE`. | `POST /clinical/triage-impact` |
| **`TASK-023`** | `src/features/readiness/RobustZScoreEngine.ts`, `TwoPhaseInjuryRiskModel.ts` | **Autocontraddizione interna:** le righe 398-399 creano i motori predittivi in `src/`, mentre la riga 404 della stessa task dichiara *"Algoritmi predittivi protetti server-side (ADR-01)"*. | Server `FLOW-3C` (`Corsia 3`) |
| **`TASK-026`** | `src/features/analysis/useVbtAnalysis.ts` (498 righe esistenti), `UniversalEncoderParser.ts`, `PapMdcAnalysisView.tsx` | `useVbtAnalysis.ts` esegue gia OLS, 1RM e Bryan Mann nel browser (in modo matematicamente divergente da `physics-engine.ts`), e `TASK-026` riga 460 definisce nel client le costanti `DEFAULT_MVT_VELOCITY_MPS = 0.30` e `IQR_MULTIPLIER = 1.5`. | `POST /vbt/calculate-profile` (`Engine 1`) |
| **`TASK-028`** | `src/features/analysis/GpsHrvFusionEngine.ts`, `DualRoleWeightingCalculator.ts`, `ColdStartBaselineFallback.ts` | Sposta nel client la fusione GPS/HRV, il calcolo dei pesi tattici e persino il fallback cold-start sull'intera rosa, costringendo inoltre a scaricare serie storiche di squadra nel browser. | `POST /team/z-score-microcycle` (`Engine 3`, righe 262-364) |
| **`TASK-029`** | `src/features/analysis/RoleBasedRagGatekeeper.ts`, `CrossModuleBaselineBridge.ts`, `src/rag/vector-store.ts` | Pipeline RAG, filtraggio ruoli e trigger clinici collocati lato browser; in `src/features/rag/useRag.ts:150-205` i template di risposta sono persino hardcoded. | `POST /api/v1/club/rag/query-and-verify` (`Engine 4`) |
| **`TASK-038`** | `src/features/nutrition/DynamicEnergyAvailabilityEngine.ts`, `MdxNutritionSync.ts`, `NutritionalRagChatbot.tsx` | Calcolo EA/REDs, sincronia carichi GPS-glucidi e query RAG collocati nel modulo React invece che nell'enclave Silo 2 server-side. | Server `FLOW-NUT-3C` (`Corsia 3`) |

> [!IMPORTANT]
> **Vincolo Non Negoziabile `ADR-01` (`TASK-045`):** In assenza di un `apiClient` Thin Client (`TASK-010C`) e di una migrazione esplicita dei calcoli proprietari verso Cloud Run (`Engine 1..5`), il criterio di accettazione finale in `IMPLEMENTATION_ROADMAP.md:824` (*"Nessun algoritmo proprietario o pesatura segreta esposta nel bundle client"*) e strutturalmente destinato al fallimento.

---

### 3.2 Falla Critica di Sicurezza GDPR Art. 9 & Art. 348 c.p. (`TASK-035`, `TASK-037`, `TASK-012`, `TASK-014`)

La piattaforma tratta dati sanitari particolari ex **GDPR Art. 9** (anamnesi PAR-Q+, 119 patologie, cartelle cliniche EMR, infortuni, HRV/sonno, amenorrea, biomarcatori ematici, plicometria/BIVA, referti medici) e operazioni riservate a professioni sanitarie regolamentate dalla legge italiana (**Art. 348 c.p.** e **Legge 3/2018**). L'audit ha individuato quattro vulnerabilita sistemiche di sicurezza legale e informatica:

1. **Illusione RLS nel Client (`TASK-035` — `MedicalSecretRlsFilter.ts`, `TASK-029` — `RoleBasedRagGatekeeper.ts`, `TASK-014` — `AthleteMedicalRecordDrawer.tsx`):**
   - `TASK-035` (riga 627) definisce `MedicalSecretRlsFilter.ts` come *"Filtro silenzioso client-side per segregazione segreto medico"*, testandolo simulando il ruolo Preparatore (riga 630). Analogamente `TASK-029` colloca `RoleBasedRagGatekeeper.ts` in `src/features/analysis/`.
   - **Falla:** Qualsiasi dato `CLINICAL_GDPR_ART9` inviato dal server al browser e filtrato in TypeScript resta integralmente leggibile nel tab Network di DevTools, nello stato React e in IndexedDB (`favorites_cache` o `t7_rag_db`), violando GDPR Art. 9 e Art. 32 (divulgazione di esistenza e contenuto).
   - **Errore di livello architetturale:** `TASK-035` tratta `PostgreSQL ltree`, `GiST`, `tsvector GIN`, `pgvector HNSW` e `FORCE ROW LEVEL SECURITY` come se fossero eseguibili in React/TS, mentre `18-software-3-flow-6c-medical-room-research-silo3.md` (righe 156-311) impone **RLS server-side su PostgreSQL Silo 2** (`rls_fav_items_select`, `rls_fav_trees_select`, `rls_fav_embed_select`) + **`RLS-Before-LLM`** prima ancora che i record raggiungano `@google/genai` o la risposta HTTP.
2. **Privilege Escalation via `TierContext` Simulator (`TASK-004`, `TASK-037`, `TASK-035`):**
   - `src/context/TierContext.tsx:43` imposta **`DEFAULT_SIMULATOR_ENABLED = true`** senza legarlo a `import.meta.env.PROD`, e `src/App.tsx:340` monta `<TierProvider>` senza `simulatorEnabled={false}`.
   - Poiche `role` e `hasClinicalLicense` sono salvati in chiaro su `localStorage` (`t7_simulated_tier`, `t7_simulated_role`, `t7_simulated_clinical_license`, righe 36-38, 469, 505, 523), qualsiasi Personal Trainer o utente non abilitato puo elevarsi in 5 secondi a `clinical_nutritionist` / `team_doctor` con `hasClinicalLicense = true`, aggirando `LegalRoleGatekeeper.tsx` (`TASK-037`) e sbloccando diete cliniche grammate, EMR (`TASK-014`) e triage su 119 patologie (`TASK-021`) in violazione dell'**Art. 348 c.p.**
   - Inoltre, nell'app live si verifica anche il bug opposto: passando a `tier3` nel `TierBadgeSwitcher`, non esiste alcun controllo UI per `setRole` o `setHasClinicalLicense`, lasciando `role` bloccato su `'athlete'` e rendendo irraggiungibili `TeamHealthAlertsBanner` e i flussi clinici.
3. **Albi Sanitari Incompleti ed Errore ORCID (`TASK-012`, `TASK-014`, `TASK-035`, `TASK-037`):**
   - **`TASK-012` (riga 177):** elenca `(FNOFI, TSRM-PSTRP, ONB)` e *"oppure certificazione ORCID ID per ricercatori indipendenti"*. Errori normativi riscontrati:
     1. Manca **`FNOMCEO`** (Ordine dei Medici Chirurghi e Odontoiatri), nonostante `src/types/tier.ts:72-84` includa `team_doctor` e `sports_doctor` in `CLINICAL_STAFF_ROLES` e `NUTRITION_PRESCRIPTION_ROLES`;
     2. **`ONB`** (Ordine Nazionale Biologi) e stato sostituito da **`FNOB`** (Federazione Nazionale Ordini Biologi), e **`FNOFI`** dal 2022/2023 e Ordine autonomo dei Fisioterapisti scorporato da TSRM-PSTRP (dove restano i Dietisti);
     3. **ORCID ID** e un identificativo bibliografico accademico, **non** un'abilitazione sanitaria ne fiscale P.IVA: consentire a chi presenta solo ORCID di superare l'onboarding sanitario Tier 2 viola l'Art. 348 c.p.
   - **`TASK-035` / `18-...md` vs `tier.ts` vs Prisma:** Le policy RLS di `18-...md` (righe 178, 191, 210, 227, 241) limitano `CLINICAL_GDPR_ART9` solo a `R4_TEAM_DOCTOR` e `R3_TEAM_PHYSIO`, `schema-prisma-silo2-bunkers.prisma:17-24` (`ClubStaffRole`) **non ha `NUTRITIONIST` ne `DIETITIAN`**, mentre `src/types/tier.ts:71-77` include `clinical_nutritionist` e `dietitian` in `CLINICAL_STAFF_ROLES`. I nutrizionisti di club verrebbero bloccati silenziosamente dalle RLS o esclusi dal censimento `TASK-013`.
4. **Conflitto E2EE vs WORM Audit Log (`TASK-015` / `FLOW-1C`) & Storage Offline Non Cifrato (`TASK-003`):**
   - `TASK-015` (riga 234) richiede *"Chat Privata Cifrata"*, mentre `FLOW-1C` (`13-...md:88, 121`) impone un registro legale immutabile **WORM** per compliance/anti-fuga notizie nel Bunker Tier 3. La E2EE client-side pura impedirebbe l'audit legale/WORM lato club (e manca qualunque protocollo di scambio/recupero chiavi), mentre TLS-in-transit + KMS-at-rest + audit WORM va chiaramente distinto.
   - `IndexedDBService` (`TASK-003`) salva `workout_sessions`, `study_notes` e `offline_queue` in chiaro senza cifratura locale ne purge al cambio `userId`, e `10-...md:217` suggerisce persino un fallback locale non cifrato in caso di HTTP 401.

---

### 3.3 Conflitti Documentali & Drift tra Regola 08, Registry, Capitolati e Prisma/API Contracts

L'audit ha censito **10 aree di conflitto documentale e di contratto** (15 discrepanze puntuali) ad alto impatto tra `IMPLEMENTATION_ROADMAP.md`, `.agents/rules/08-miro-architecture-blueprint.md`, `MASTER-FLOWCHART-REGISTRY.md`, Capitolati `#01..#25`, `schema-prisma-silo*.prisma`, `api-contracts-spec.json` e `src/`:

1. **Colonna 5, Colonna 6, Colonna 7 & Regola 08 Drift:**
   - `.agents/rules/08-miro-architecture-blueprint.md:45-52` mappa ancora la Colonna 6 a `#06 Movely Desk-Care`, `#12 Physio Rehab ROM/VAS`, `#18 Medical Room Silo 3 Lake` e **omette interamente la Colonna 7 Nutrizione** (dichiarando ancora 18 flowchart invece di 25).
   - `MASTER-FLOWCHART-REGISTRY.md` e `IMPLEMENTATION_ROADMAP.md` mappano invece la Colonna 5 (`TASK-030..032`) a **Libreria Fonti**, la Colonna 6 (`TASK-033..035`) a **Preferiti Multi-Tier**, e la Colonna 7 (`TASK-036..038`) a **Diario Nutrizione**.
   - I nomi fisici dei file capitolato in Colonna 5 (`05-...together-social-b2c`, `11-...together-pro-business`, `17-...tactical-video-cv`) e Colonna 6 (`06-...movely-desk-care`, `12-...physio-rehab-rom`, `18-...medical-room-research-silo3`) non corrispondono piu ai contenuti (e i file di Colonna 5 non hanno nemmeno la *Governance Note* presente in Colonna 6).
2. **Moduli Orfani Scomparsi (`ex-#12` & `ex-#18`):**
   - **Physio Rehab ROM & Scala VAS (`ex-#12`)** e **Silo 3 De-identified Research Warehouse ETL (`ex-#18`, `M10`)** risultano parcheggiati nei rispettivi capitolati ma **non possiedono alcuna task** in `TASK-001..045`.
3. **`pro_favorites` Silo 1 Pro vs Silo 2 (`TASK-034`):**
   - `MASTER-FLOWCHART-REGISTRY.md:66` (`#08 FLOW-2B`) colloca `pro_favorites su Silo 2`.
   - Lo stesso file alla riga 246, `12-...md:54-58`, `TASK-034` (righe 603, 611) e `src/context/TierContext.tsx:226-236` impongono **`Silo 1 Pro`** (Silo 2 e esclusivo Tier 3 Bunker KMS). Inoltre `src/types/tier.ts:22-25` non definisce affatto `'silo1_pro'` in `DataSiloPartition` (ha solo `silo1_consumer`, `silo2_club_bunker`, `silo3_research`).
4. **Bug Companion Apps in `src/types/tier.ts`:**
   - `src/types/tier.ts:86-123` inserisce `'companion_movely'` **solo in `TIER3_ALLOWED_MODULES`** (escludendolo da Tier 1 e Tier 2) ed esclude `'companion_together'` da `TIER1_ALLOWED_MODULES` — in diretta contraddizione con `FLOW-M1` (`#19`, riga 407), `FLOW-TS1` (`#20`), `TASK-011`, `TASK-020` e `TASK-039`.
5. **Conflitto RAG in Tier 2 (`TASK-018` vs `TASK-021` & Regola 08):**
   - `TASK-018` (riga 292), `FLOW-2B` (righe 21, 47) e `MASTER-FLOWCHART-REGISTRY.md:64` attribuiscono al Tier 2 un *"RAG 70% su 322 paper PubMed"*.
   - Al contrario, Regola 08 (righe 15, 32), `FLOW-4B` (`Registry:156`), `FLOW-5B` (`Registry:209`), `FLOW-6B` (`Registry:246`) e `TASK-021` (riga 354) vietano categoricamente **"NO RAG" in Tier 2** (la quota `70%` indica potenza/quota di inferenza AI, non un motore RAG vettoriale).
6. **Conflitto AI in Tier 1 (`FLOW-3A` vs `TASK-020`):**
   - `TASK-020` (riga 343) impone *"Nessuna connessione a data analisi o AI"*.
   - `FLOW-3A` (`03-...md:30, 43, 53, 77, 104, 133, 221`) e `MASTER-FLOWCHART-REGISTRY.md:94` prevedono *"Spiegazioni AI generiche"* tramite microservizio `AI Generic Summarizer`.
7. **Incompatibilita Dimensione `pgvector` in Silo 2 (`17-...md` vs `18-...md`):**
   - `17-software-3-flow-5c-tactical-video-cv.md` (righe 51, 111-112, 153) specifica `t7-biomedical-embed-1536` con **`vector(1536)`**.
   - `18-software-3-flow-6c-medical-room-research-silo3.md` (righe 53, 139-148, 416) specifica `@google/genai` `gemini-embedding-2` con **`VECTOR(768)`**. Le due colonne condividono Silo 2 `pgvector` e devono standardizzare una sola dimensione.
8. **Vuoto di Contratti in `api-contracts-spec.json` & Schemi Prisma:**
   - `api-contracts-spec.json` contiene **zero endpoint** per: Flow 4A (`angles-calculate`), Flow 4B (`live-session`, `wearable-t7/lactate`, `share-1to1`), Flow 4C (`universal-upload`, `rag/query-and-verify`, `rag/verify-workout-plan`, `export-dossier`), VBT PAP (`pap-analysis`), Libreria Fonti (`TASK-030..032`), Preferiti (`TASK-033..035`), Nutrizione (`TASK-036..038`), Profilo/SSO (`TASK-039`), Abbonamenti/Token/Store (`TASK-041`), Global Chatbot SSE (`TASK-042`). Inoltre `POST /video/analyze-biomechanics` (righe 460-519) restituisce solo 4 scalari sul ginocchio e non la serie temporale Kinepose (`TASK-027`).
   - `schema-prisma-silo1-social.prisma` e `schema-prisma-silo2-bunkers.prisma` mancano di **tutti** i modelli per `pro_profiles`, `compliance_dossiers`, EMR Tier 2, `Sources/Study Area`, `Favorites` (`user_favorites`, `pro_favorite_*`, `club_favorite_*`), `Nutrition` (Tier 1/2/3), `TeamWorkgroups` e `WeeklyScientificBulletin`.
9. **Disallineamento Catalogo Esercizi (`296` vs `328`):**
   - `src/data/exercises/index.ts:31-39` esporta gia **328** esercizi (`296` base + `32` `clinical-knee.ts` `cli_01..cli_32`), e `CatalogView.tsx` li mostra tutti.
   - `test_check.py:39-59` e `navigation-config.tsx:80` dichiarano e validano esattamente `296` (fallendo se i 6 file base cambiano e non contando `cli_01..cli_32`).
10. **Contraddizioni Numeriche & Domain Enums in `src/types/` vs Capitolati:**
    - **Tier 2 Max Atleti:** `07-...md:22` promette *"portafoglio clienti illimitato"*, mentre `TASK-012` (riga 179) e `src/types/tier.ts:68` impongono `MAX_ATHLETES_TIER2 = 50`.
    - **Ruoli RBAC (4 enum incompatibili):** `src/types/tier.ts` (11 ruoli) vs `TASK-001` (7) vs Prisma Silo 1 (5) vs Prisma Silo 2 (6, senza `NUTRITIONIST`, `ADMIN`, `ATHLETE`) vs Capitolati (`R1..R5`).
    - **`TacticalRole` IT vs EN:** `src/types/athlete.ts` usa chiavi inglesi (`full_back`, `winger`), `api-contracts-spec.json:291-300` usa chiavi italiane (`TERZINO_FLUIDIFICANTE`, `ALA_ATTACCO`).
    - **Readiness (`src/types/readiness.ts` vs `TASK-023`):** `DecoupledSubScores` in `src/types/readiness.ts:42-48` ha **5** campi invece di **4**; `PVTB_LAPSE_THRESHOLD_MS = 355` vs `500 ms` in `TASK-023`; `ISI 2000-10000 ms` (`TASK-023`) vs `1000-4000 ms` (`FLOW-3C:122`); `twoPhaseRationalePercentage` commentato `70%` (`readiness.ts:74`) su modulo Tier 3 (`100%`).
    - **Nutrizione (`src/types/nutrition.ts` vs `23/24-...md`):** `CAFFEINE_CURFEW_HOUR_24H = 16` (curfew 16:00) vs `24-...md:60` (`> 200 mg dopo le 17:00`); `DietaryPattern` include `'pescatarian'` non ammesso dal `CHECK` SQL (`23-...md:263`); mancano `sex` e `ageYears` in `BodyMetricsEntry`/`Athlete`/`JacksonPollock7`.
    - **VBT / Unita SI:** `f0` in `kg` vs `f0_N` in `N` (`physics-engine.ts` vs `power-curve.ts`); `calculateRSI` senza conversione `ms -> s` (`test-registry.ts` vs `physics-engine.ts`); `GRAVITY_MPS2 = 9.81` vs `STANDARD_GRAVITY_MPS2 = 9.80665`.
    - **Disallineamento `IMPLEMENTATION_ROADMAP.md`:** L'Indice (righe 16-17) segna ancora `[ ]` per `TASK-009` (`[x]` a riga 112) e `TASK-010` (`[x]` a riga 133), generando 37 `[ ]` in TOC contro 35 `[ ]` negli header (`TASK-011..045`); riga 127 cita `tests/layout-shell.test.ts` al posto di `tests/ui-states.test.ts`; riga 849 attribuisce `TASK-008` a `faece7b` invece di `27fb205`; riga 850 riporta `*In Corso*` invece di `acb739c`; `ui-research/biomechanics-video-analysis-spec.md:177-195` cita i vecchi ID `TASK-013..023`.

---

### 3.4 Dipendenze `package.json` Mancanti & Limiti Piattaforma Browser / iOS Safari PWA

Dall'ispezione diretta di `package.json` (righe 14-31), le dipendenze runtime installate sono **solo 4**: `react` (`^18.3.1`), `react-dom` (`^18.3.1`), `chart.js` (`^4.4.2`), `exceljs` (`^4.4.0`). Tra le `devDependencies` figurano `@types/chart.js: ^2.9.41` (obsoleto rispetto a Chart.js v4), `vite-plugin-pwa: ^0.20.0` (inutilizzato in `vite.config.ts`) e `dependency-cruiser: ^18.6.0` (inutilizzato), mentre **manca `tsx`** invocato da `test_check.py`.

| Capacita Richiesta dalla Roadmap | Task Coinvolte | Pacchetti Mancanti in `package.json` | Limite Piattaforma Browser / iOS Safari PWA & Mitigazione Obbligatoria |
| :--- | :--- | :--- | :--- |
| **Rendering 3D & Mesh Draco** | `TASK-017`, `TASK-019` | `three`, `@types/three`, `draco_decoder.wasm`, `draco_wasm_wrapper.js` (e **0** file `.glb`/`.mp4` nel repo) | **WebGL context cap su iOS Safari (~8 contesti)** e memory limit: obbligo `dispose()` deterministico su chiusura modale e **runtime LRU cache** (mai in `CORE_ASSETS` SW). |
| **Video Processing / WebCodecs / Multi-Cam 4K** | `TASK-018`, `TASK-019`, `TASK-024`, `TASK-027` | `mp4box.js` / `mp4-muxer`, `@types/dom-webcodecs`, `hls.js` | **WebCodecs non legge/scrive `.mp4`/`.mov`** senza muxer/demuxer. iOS Safari ha limitazioni H.264/AAC su `VideoEncoder`, limita decoder HW a **1-2 stream 4K** simultanei (rischio OOM WebKit su 4K120), e `requestAnimationFrame` e **cappato a 60Hz** (niente playback 120fps reali). `<video>` non espone timecode SMPTE ne indice frame VFR: usare `requestVideoFrameCallback()` + slow-motion `0.25x/0.5x`. |
| **Computer Vision / Pose 60fps** | `TASK-025`, `TASK-027` | `@mediapipe/tasks-vision`, `@tensorflow/tfjs` o `onnxruntime-web` | Impossibile inviare raw `1080p@60fps` a Cloud Run con RTT `< 45 ms`: estrarre landmark 2D in Web Worker locale (30-60fps) o elaborare in batch asincrono server-side (`TASK-027`). `10 M TIME` / `STEP (m)` richiedono **omografia planare a 4 punti** calibrata (non presente in `TASK-027`). |
| **FEA 3D Stress Fibre Muscolari (MPa)** | `TASK-019` | Solver HPC server-side | **Irrealizzabile in browser JS.** Va trasformato in visualizzatore passivo di mappe vertex-color pre-calcolate server-side (allineando `MPa` vs `N` in `FLOW-2C` e `metrology-guard.ts`). |
| **Watermark Forense Dinamico** | `TASK-019`, `TASK-027` | DRM HLS FairPlay/Widevine + shader server | Un overlay `<canvas>` client-side si elimina in 2 secondi da DevTools (`element.remove()`). Deve essere impresso server-side negli stream HLS. |
| **Export Binari (`.pdf`, `.docx`, `.pptx`)** | `TASK-020`, `TASK-021`, `TASK-028`, `TASK-036`, `TASK-037` | `jspdf` / `pdf-lib`, `docx`, `pptxgenjs` | `src/logic/pdf-exporter.ts` usa `window.open` + `window.print()`, che fallisce nelle PWA standalone iOS (popup bloccati) e non genera PDF statici `read-only` scaricabili; inoltre soffre di XSS su `document.write`. |
| **PDF Reader / Annotazione & Audio ASR** | `TASK-029`, `TASK-030`, `TASK-031`, `TASK-038` | `pdfjs-dist` / `react-pdf`, `mammoth`, `whisper` | Multi-page high-DPI `<canvas>` satura il cap memoria (~384 MB) di iOS Safari; `MediaRecorder` su iOS registra `audio/mp4` AAC (non `audio/webm` Opus). Trascrizione vocale e ingestion multi-formato vanno su Cloud Run `Engine 4`. |
| **Web Bluetooth (`navigator.bluetooth`)** | `TASK-006`, `TASK-025`, `TASK-040` | Nessun SDK browser puo aggiungerlo su WebKit | **iOS Safari, iPadOS Safari e tutte le PWA iOS NON supportano Web Bluetooth.** In aggiunta Garmin/Catapult/Kistler non usano GATT browser standard. Serve fallback esplicito (app bridge nativa Capacitor/WebBLE, import file CSV/XLSX, cloud webhook). |
| **Precisione PVT-B Sub-ms, Drag & Drop, Web Push & Storage** | `TASK-003`, `TASK-015`, `TASK-016`, `TASK-023` | N/A (limiti API WebKit) | `performance.now()` su Safari WebKit e arrotondato a **`1 ms`** e i pannelli touch campionano a 60-120Hz (niente "sub-millisecondo"); HTML5 Drag & Drop non funziona su iOS touch (usare modali/PointerEvents); Web Push iOS richiede >= 16.4 + Home Screen standalone; `AudioContext` parte `suspended`; IndexedDB non persistente subisce eviction dopo 7 giorni su iOS. |
| **Verifica Antidoping & Registri Esterni** | `TASK-011`, `TASK-012`, `TASK-013`, `TASK-038` | Backend BFF / Proxy Corsia 3 | `api.wetestyoutrust.com` non esiste come REST API pubblica CORS-enabled; VIES, INI-PEC, Albi, Stripe Identity, SAML 2.0 ACS (`/saml/consume`), mTLS X.509 e Turnstile sono bloccati da CORS/TLS/segreti e richiedono server. |

---

### 3.5 Colli di Bottiglia del Grafo Dipendenze (DAG) & Anti-Pattern `TASK-043`

L'analisi strutturale del grafo delle dipendenze (`TASK-001`..`TASK-045`) rileva 0 cicli ma una **profondita massima patologica di 12 livelli**, causata da **9 archi falsi o sovra-bloccanti**, **2 archi mancanti** e dalla scelta errata di rinviare tutta l'integrazione in `App.tsx` alla coda finale (`TASK-043`).

#### Matrice delle Dipendenze Errate e Mancanti

| Arco in Roadmap | Diagnosi Architetturale | Effetto Bloccante | Correzione sul DAG |
| :--- | :--- | :--- | :--- |
| `TASK-012 -> TASK-011` | Falsa dipendenza verticale tra Tier: l'onboarding P.IVA (`FLOW-1B`) non usa PAR-Q+ ne Codice Azienda Movely (`FLOW-1A`). | Serializza inutilmente Tier 2 dietro Tier 1. | Rimuovere arco; far dipendere da `004, 009, 010B` (+ `OnboardingStepShell` condiviso). |
| `TASK-013 -> TASK-012` | Falsa dipendenza verticale tra Tier: il KYB/SAML/KMS Enterprise (`FLOW-1C`) sostituisce la verifica P.IVA individuale (`07-...md:214`). | Serializza tutto il Tier 3 dietro Tier 2 (`014, 019, 022, 023, 029, 032, 035, 038, 039, 041, 042`). | Rimuovere arco; far dipendere da `004, 009, 010B`. |
| `TASK-014 -> TASK-013` | Dipendenza sovra-bloccante: il Roster (fino a 50 atleti) e il Semaforo RTP servono anche a Tier 2 Pro (`TASK-012`, `TASK-021`). | Blocca Roster, Inbox (`015`), Calendario (`016`), Profilo (`039`) e Abbonamenti (`041`) dietro Enterprise KMS. | Rimuovere arco; far dipendere `014` da `004, 005, 009, 010B`. |
| `TASK-026 -> TASK-025` | Falsa dipendenza di dominio: VBT & PAP (`src/physics/`, `src/parser/`) non dipendono dalla Live Camera WebRTC (`025`). | Blocca il modulo VBT/PAP (gia esistente al 70%) dietro Computer Vision e BLE lattato. | Rimuovere arco; far dipendere `026` da `002, 006, 009, 010C`. |
| `TASK-028 -> TASK-027` | Falsa dipendenza di dominio: la fusione tabellare GPS/HRV + Dual-Role + Cold-Start non dipende dal video viewport 120fps (`027`). | Blocca `M06`, `029`, `032`, `035`, `038`, `042` dietro Kinepose 120fps. | Rimuovere arco; far dipendere `028` da `002, 005, 010C, 014`. |
| `TASK-032 -> TASK-029` | Dipendenza sovra-bloccante: l'AI Studio della Libreria Fonti (`032`) viene paralizzata dall'intera pipeline Video/VBT/GPS/Readiness (`029` -> `023/028` -> `027/025`). | Impedisce di sviluppare Colonna 5 Tier 3 in parallelo con Colonna 4. | Rimuovere `032 -> 029`; estrarre `RagIngestionService` leggero e dipendere da `004, 010C, 031`. |
| `TASK-039 -> TASK-014` | Falsa dipendenza cross-Tier: il Profilo Personale Utente (anche Tier 1 / ponte Movely) non dipende dalla Cartella EMR di squadra (`014`). | Blocca Profilo (`039`) e Monetizzazione (`041`) in fondo alla catena Tier 3. | Rimuovere arco; far dipendere `039` da `004, 009, 010, 010B` (+ opzionale `011`). |
| `TASK-040 -> TASK-025, 028` | Dipendenze spurie: l'hub BLE consuma `BleContext` (`TASK-006`) e `TierContext` (`TASK-004`), non WebRTC Camera o GPS/HRV Fusion. | Ritarda l'hub hardware alla coda del progetto. | Rimuovere `040 -> 025, 028`; far dipendere `040` da `004, 006, 009`. |
| `TASK-041 -> TASK-039` | Accoppiamento inutile: Abbonamenti/Token/Ad-Gating dipendono da `TierContext` (`004`) e `TierUpgradeModal` (`008`), non dal Dossier Salute (`039`). | Ritarda i test di gating/monetizzazione. | Rimuovere arco; far dipendere `041` da `004, 008, 009, 010B`. |
| `TASK-038` & `TASK-042` (Archi Mancanti) | `TASK-038` omette `TASK-028` (GPS/HRV per `MdxNutritionSync`) e `TASK-029` (RAG nutrizionale); `TASK-042` omette `TASK-004` (`useTier`) e `TASK-005` (`useAthleteContext`). | Moduli implementati senza i provider o contratti upstream richiesti. | Aggiungere `028, 029` a `038` (o adapter condivisi) e `004, 005` a `042`. |

#### Confronto Topologico del Percorso Critico (DAG Attuale vs DAG Corretto)

```mermaid
flowchart LR
  subgraph DAG_ATTUALE["DAG Attuale in Roadmap (Profondita 12 - Catene Bloccanti)"]
    A04["TASK-004 / 009"] --> A11["TASK-011 (T1)"]
    A11 --> A12["TASK-012 (T2)"]
    A12 --> A13["TASK-013 (T3 KMS)"]
    A13 --> A14["TASK-014 (Roster EMR)"]
    A14 --> A39["TASK-039 (Profilo)"]
    A39 --> A41["TASK-041 (Billing)"]
    A24["TASK-024 (Goniometro)"] --> A25["TASK-025 (Camera)"]
    A25 --> A26["TASK-026 (VBT)"]
    A25 --> A27["TASK-027 (Kinepose)"]
    A27 --> A28["TASK-028 (GPS/HRV)"]
    A28 --> A29["TASK-029 (RAG Bridge)"]
    A29 --> A32["TASK-032 (Fonti T3)"]
  end

  subgraph DAG_CORRETTO["DAG Risanato (Profondita 6-7 / 5 Wave Parallele)"]
    B09["TASK-004..010 + 010B (Auth) + 010C (ApiClient)"] --> B11["TASK-011 (T1)"]
    B09 --> B12["TASK-012 (T2)"]
    B09 --> B13["TASK-013 (T3)"]
    B09 --> B14["TASK-014 (Roster T2/T3)"]
    B09 --> B39["TASK-039 (Profilo)"]
    B09 --> B40["TASK-040 (Devices)"]
    B09 --> B41["TASK-041 (Billing)"]
    B09 --> B26["TASK-026 (VBT/PAP)"]
    B14 --> B28["TASK-028 (GPS/HRV)"]
    B09 --> B24["TASK-024 (Goniometro)"]
    B24 --> B25["TASK-025 (Camera)"]
    B24 --> B27["TASK-027 (Kinepose)"]
    B09 --> B30["TASK-030 (Fonti)"]
    B30 --> B31["TASK-031 (Study Area)"]
    B31 --> B32["TASK-032 (AI Studio)"]
  end
```

#### Anti-Pattern "Big-Bang Integration" in `TASK-043`
Rimandare a `TASK-043` l'integrazione in `src/App.tsx` di **33 moduli** (`TASK-010`..`TASK-042`) ha gia prodotto effetti degenerativi osservabili nel codebase vivo:
- `src/App.tsx:249` passa `<GlobalNavigationShell showNavigation={false}>`, rendendo codice morto `SidebarNav`, `BottomNav` e `TierUpgradeModal` (`TASK-008`, marcato `[x]`).
- `ControlRoomView` (`TASK-010`, marcato `[x]`) e `ViewStateContainer` (`TASK-009`, marcato `[x]`) hanno **zero import** in `src/App.tsx` e nelle 6 viste attive (`CatalogView`, `ProgrammingView`, `AnalysisView`, `SourcesView`, `RagView`, `FavoritesView`).
- **7 task non appartengono nemmeno alla chiusura transitiva di `TASK-043`** (`TASK-015`, `TASK-018`, `TASK-019`, `TASK-031`, `TASK-032`, `TASK-034`, `TASK-035`), rimanendo isolate fino al collaudo finale `TASK-045`.
- **50 file su 154 in `src/`** risultano gia oggi irraggiungibili staticamente da `src/main.tsx` (inclusi `src/physics/`, `src/parser/`, `src/services/storage/`, `PAPAnalysisView.tsx`, 7 stub di re-export).

---

### 3.6 Funzioni & Task Mancanti / Sotto-Specificate

Confrontando la Roadmap con i capitolati, `api-contracts-spec.json`, gli schemi Prisma e `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md`, mancano **5 blocchi infrastrutturali essenziali** da inserire prima di proseguire oltre `TASK-010`:

1. **Auth, JWT Session & RBAC Layer (Proposta `TASK-010B`):**
   - `api-contracts-spec.json:568-764` definisce `/auth/register`, `/auth/login` (password + WebAuthn/Passkeys) e `/auth/club-invite` con `accessToken` Bearer (`expiresIn: 900` s), e `TierContext.tsx:147-151` richiede che in produzione Tier, Ruolo e Licenza clinica arrivino dal JWT. Nessuna delle 45 task crea `AuthContext`, login UI, token refresh a 900s, gestione `401` o BFF per SAML/mTLS/VIES.
2. **Thin-Client API Gateway Adapter & Sync Drain Worker (Proposta `TASK-010C`):**
   - Nessuna task implementa `src/services/api/apiClient.ts` (`Authorization`, `X-Club-Tenant-ID`, `Idempotency-Key`, backoff, mapping `401/403/409/422/429/503`) ne il worker HTTP che drena `SyncQueueService` (`TASK-003`) verso `Engine 1..5`, ne gestisce il refactor dei motori attualmente client-side (`src/physics/`, `src/logic/`, `src/rag/`).
3. **Silo 3 Research Hub Opt-In ETL & Researcher Portal (`M10`, ex-`#18`):**
   - `CAPITOLATO:51`, `schema-prisma-silo2-bunkers.prisma:86` (`optInResearchWarehouse`), `schema-prisma-silo3-research.prisma`, `src/types/tier.ts:19,25` (`researcher`, `silo3_research`) e `ControlRoomView.tsx` (`ROLE_RESEARCHER_RESTRICTED`) predisporrebbero il Silo 3 Research Hub, ma nessuna task implementa la UI di opt-in/revoca GDPR ne `ResearchHubView` per il ruolo `researcher`.
4. **Physio Rehab Protocol, Scala VAS & Serial ROM (`FLOW-6B`, ex-`#12`):**
   - `schema-prisma-silo2-bunkers.prisma:117-131` modella `ClinicalKneePrescription` (`cli_01..cli_32`, `targetRomMinDeg`, `targetRomMaxDeg`), ma manca il workflow dedicato al `physiotherapist` per registrare longitudinalmente punteggio dolore **VAS (0-10)**, recupero **ROM seriale** post-seduta e criteri clinici di avanzamento tra fasi RTP.
5. **Infrastruttura Condivisa Anti-Duplicazione (Shared Primitives — `TASK-010D`):**
   - **Unified Multi-Format Exporter (`src/services/export/`):** oggi frammentato tra `excel-exporter.ts`, `pdf-exporter.ts` (XSS-prone) e 5 task ridondanti (`TASK-020`, `021`, `028`, `036`, `037`).
   - **Shared Video / Canvas Timeline Primitive (`src/components/media/`):** per `TASK-018`, `019`, `024`, `027` (`requestVideoFrameCallback`, letterbox normalization, playback speed).
   - **Unified RBAC / Clinical Sensitivity Guard & Focus-Trap Hook (`src/components/guards/`, `src/hooks/useModalDialog.ts`):** per eliminare l'assenza di focus trap/Escape su `6/6` modali attive e centralizzare il gatekeeping UI (`Art. 348 c.p.` / `GDPR Art. 9`).

---

## SEZIONE 4 — Revisione Analitica Puntuale di Tutte le 45 Task (`TASK-001`..`TASK-045`)

Di seguito e riportata l'analisi individuale integrale di tutte le 45 task censite in `IMPLEMENTATION_ROADMAP.md`, organizzate nelle 12 Macro-Sezioni originali senza alcuna omissione o accorpamento.

---

### Macro-Sezione 1: Architectural Foundation, Typing System & Storage Engine (Layer 0) — `TASK-001`..`TASK-006`

#### `TASK-001`: Core Domain Types & SI Units Expansion (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - `DataSiloPartition` (`src/types/tier.ts:22-25`) prevede solo `silo1_consumer`, `silo2_club_bunker`, `silo3_research`, omettendo `silo1_pro` (necessario per `TASK-012`, `018`, `021`, `031`, `034`, `037`).
  - `src/types/tier.ts:86-123` confina `'companion_movely'` al solo `TIER3_ALLOWED_MODULES` ed esclude `'companion_together'` da `TIER1_ALLOWED_MODULES` (in contrasto con `FLOW-M1`, `FLOW-TS1`, `TASK-011`, `020`, `039`). `AppModuleId` (righe 31-43) non include gli ID per `#roster`, `#calendario`, `#profilo`, `#dispositivi`, `#abbonamenti`, `#comunicazioni`.
  - `src/types/readiness.ts` contiene 4 conflitti diretti con `TASK-023` e `FLOW-3C`: `DecoupledSubScores` (righe 42-48) ha **5** domini invece di **4**; `twoPhaseRationalePercentage` (riga 74) cita `70%` su un modulo esclusivo Tier 3 (`100%`).
  - `src/types/nutrition.ts` ha `CAFFEINE_CURFEW_HOUR_24H = 16` vs `17:00 (> 200 mg)` in `24-...md:60`, `DietaryPattern` include `'pescatarian'` assente dal `CHECK` SQL (`23-...md:263`), e sia `BodyMetricsEntry` sia `JacksonPollock7` sia `Athlete` (`src/types/athlete.ts:71-89`) mancano dei campi `sex` e `ageYears` obbligatori per BMR e plicometria.
  - `ClinicalStatus` (`src/types/athlete.ts:20`) e un mero alias di `AthleticAvailabilityStatus` (4 stati), generando ambiguita con le diagnosi cliniche EMR. `TacticalRole` usa chiavi inglesi (`full_back`, `winger`) incompatibili con `api-contracts-spec.json:291-300` (`TERZINO_FLUIDIFICANTE`, `ALA_ATTACCO`). `src/types/physics.ts:239` usa `STANDARD_GRAVITY_MPS2 = 9.80665` vs `9.81` in `physics-engine.ts:31`. Mancano `AuthSession`, `JwtClaims`, `MedicalRecord`, `InjuryEvent`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `DeidentifiedResearchAthlete` (`src/types/athlete.ts:95-108`), `canPrescribeNutrition` (`src/types/tier.ts:175-180`), `MAX_ATHLETES_TIER2 = 50` (`tier.ts:68`) e `LEA_THRESHOLD_KCAL_KG_FFM = 30.0` (`nutrition.ts:11`) sono gia ben strutturati e vanno importati ovunque evitando costanti duplicate.
  - Unificare `ScientificPaper` (`src/types/sources.ts:33`) e `ScientificSource` (`src/types/rag.ts:14-25`).
- **Correzione Specifica Richiesta:**
  1. Aggiungere `'silo1_pro'` a `DataSiloPartition`, correggere `TIER1_ALLOWED_MODULES` / `TIER2_ALLOWED_MODULES` per le companion app, ed estendere `AppModuleId`.
  2. Allineare `DecoupledSubScores` ai 4 domini ufficiali, aggiungere `sex` e `ageYears` in `athlete.ts`/`nutrition.ts`, introdurre i tipi `AuthSession`, `MedicalRecord`, `InjuryEvent`, e rimuovere `@deprecated LoadVelocityPoint` in `physics.ts`.

#### `TASK-002`: Metrological Validator & SI Guard (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Bug bloccante su `py test_check.py`:** `src/utils/number-format.ts:71-76` (`createFixedItFormatter`) istanzia `new Intl.NumberFormat('it-IT', { minimumFractionDigits, maximumFractionDigits })` **senza `useGrouping: false`**. Su Node `v20.18.0` (ICU/CLDR), `formatForce(2450)` restituisce `'2.450\u202FN'` invece di `'2450\u202FN'` atteso da `tests/metrology-guard.test.ts:264`, causando il fallimento con `exit code 1` allo step `[8/17]` di `py test_check.py` (bloccando gli step `[9/17]..[17/17]`).
  - Mancano il validatore/formatter per lo stress meccanico in `MPa` (richiesto da `TASK-019`) e un helper centralizzato per durata (`s`/`ms` con soglia esplicita per `calculateRSI`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/utils/metrology-guard.ts` (581 righe) e `src/utils/number-format.ts` (307 righe) implementano un'architettura ottima (hot-path non allocante + boundary-path `ValidationResult<T>`, `-0 -> +0`, rifiuto `0x/0b/0o`, `\u202F`). Tuttavia non sono ancora adottati in `src/features/analysis/`, `src/features/programming/` ne `src/physics/`.
- **Correzione Specifica Richiesta:**
  1. Impostare `useGrouping: false` in `createFixedItFormatter` (`src/utils/number-format.ts:71-76`) o aggiornare la specifica/test `tests/metrology-guard.test.ts:264` in modo coerente per sbloccare `py test_check.py`.
  2. Aggiungere `validateStressMPa` / `formatStressMPa` e imporre l'uso di `metrology-guard.ts` nelle viste VBT e Programmazione.

#### `TASK-003`: Offline Storage Engine & IndexedDB Wrapper (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Codice completamente orfano:** `0` import in tutto `src/` al di fuori di `src/services/storage/` e `tests/storage-engine.test.ts`.
  - `SyncQueueService` (`sync-queue.ts`) gestisce coda, `peekPending`, `markSyncing`, `markCompleted`, `markFailed` e zombie recovery, ma **non dispone di alcun worker di trasporto HTTP (`flush()` / `processQueue()`)** ne di listener `online` / Background Sync.
  - `WorkoutSessionRecord`, `StudyNoteRecord` e `QueuedTransaction.payload` sono salvati **in chiaro** in IndexedDB (`indexeddb.ts`) e privi di purge per `userId`/`tenantId` al logout (rischio leak GDPR Art. 9 su tablet di squadra condivisi).
  - Su iOS Safari PWA non installata su Home Screen, IndexedDB subisce eviction dopo 7 giorni (`navigator.storage.persist()` non invocato). `InMemoryStorageEngine` perde i dati al reload in Private Browsing.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Esistono gia gli store `workout_sessions`, `study_notes`, `favorites_cache` (con `folderId` e `tags`), `offline_queue`, mentre `useFavorites.ts` (`localStorage`), `data-persistence.ts` (`localStorage`) e `src/rag/vector-store.ts` (`t7_rag_db` autonomo) duplicano la persistenza.
- **Correzione Specifica Richiesta:**
  1. Collegare `SyncQueueService` a un `apiClient` reale (`TASK-010C`), aggiungere cifratura WebCrypto AES-GCM per record sensibili e `purgeUserData(userId)` al logout.
  2. Migrare `useFavorites.ts` e `useWorkoutWizard.ts` su `IndexedDBService` e dismettere `t7_rag_db` per flussi clinici.

#### `TASK-004`: Tier & RBAC Context Provider (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Falla sicurezza produzione:** `DEFAULT_SIMULATOR_ENABLED = true` (`src/context/TierContext.tsx:43`) non e legato a `import.meta.env.PROD`, e `src/App.tsx:340` monta `<TierProvider>` senza `simulatorEnabled={false}`. Chiunque puo mutare `t7_simulated_tier`, `t7_simulated_role`, `t7_simulated_clinical_license` in `localStorage` ed elevarsi a `tier3` / medico (Art. 348 c.p.).
  - **Bug operativo simulator:** Nessun componente UI espone `setRole` o `setHasClinicalLicense`. Passando a `tier3` nel `TierBadgeSwitcher`, `applyTierChange` mantiene `role = 'athlete'` (`TierContext.tsx:383`), impedendo l'attivazione di `TeamHealthAlertsBanner` e delle viste staff nell'app live.
  - `resolveDataSilo` (`TierContext.tsx:226-236`) mappa Tier 2 su `silo1_consumer` anziche `silo1_pro`.
  - Le 6 viste feature attive (`CatalogView`, `ProgrammingView`, `AnalysisView`, `SourcesView`, `RagView`, `FavoritesView`) **non importano `useTier()`**, rendendo inoperante tutto il feature gating.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riutilizza correttamente `TIER_PERMISSIONS_MATRIX` e `CLINICAL_STAFF_ROLES` da `src/types/tier.ts`, ma va accoppiato a `AuthContext` (`TASK-010B`).
- **Correzione Specifica Richiesta:**
  1. Impostare `DEFAULT_SIMULATOR_ENABLED = !import.meta.env.PROD`, derivare Tier/Ruolo/Licenza da `AuthSession` JWT in produzione e aggiungere selettore `role` / `hasClinicalLicense` in `TierBadgeSwitcher` solo in dev-mode.
  2. Mappare Tier 2 su `'silo1_pro'` in `resolveDataSilo` e applicare `useTier()` su tutte le rotte e viste attive.

#### `TASK-005`: Global Athlete & Squad Context Provider (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - `AthleteProvider` (`src/context/AthleteContext.tsx:409-411`) applica `enforceSingleAthlete` in Tier 1, ma **non applica il tetto `MAX_ATHLETES_TIER2 = 50`** quando riceve `initialAthletes` in Tier 2.
  - `STORAGE_KEY_CONTEXT` (`t7_active_context`) non e prefissato per `userId`/`tenantId`, rischiando di mantenere `selectedAthleteId` residui al cambio utente.
  - `DEMO_ATHLETES` (`righe 50-119`) contiene dati anagrafici e stati clinici (`availabilityStatus`, `currentRtpPhase`) non legati ad `AuthContext`.
  - **Scollegato a runtime:** Nessuna delle 6 viste montate in `App.tsx` legge `useAthleteContext()` (`useVbtAnalysis.ts:97` usa `'Mario Rossi'` hardcoded e `useWorkoutWizard.ts:66` usa `'Atleta Esempio'`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Espone gia `selectAthleteAndMode` / `selectTeamAndMode` (Regola dei 2 click) pronti per essere consumati da `AnalysisView`, `ProgrammingView`, `RosterListView` e `ControlRoomView`.
- **Correzione Specifica Richiesta:**
  1. Enforzare `MAX_ATHLETES_TIER2` in Tier 2, isolare `STORAGE_KEY_CONTEXT` per `userId`, aggiungere mutazioni CRUD roster per `TASK-014` e cablare `useAthleteContext()` nelle viste attive.

#### `TASK-006`: Hardware & BLE Telemetry Context Provider (`[x]` in Roadmap | Dipendenze: nessuna)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Spoofing Hardware Tier 2:** `classifyNativeDevice` (`src/context/BleContext.tsx:318-339`) imposta `isT7Proprietary = true` verificando se `nativeDevice.name.toLowerCase().includes('t7')`. Qualsiasi dispositivo BLE terzo rinominato `"T7-Fake"` aggira il blocco Tier 2.
  - **Parser Lattato errato:** `GATT_T7_LACTATE_SENSOR_SERVICE_UUID` (`BleContext.tsx:220-223`) e mappato su `parserKind: 'heart_rate'`, invocando `parseHeartRateMeasurement()` (`righe 385-416`) ed emettendo solo BPM/RR invece di `LactateAnalyzerTelemetryFrame.bloodLactateMmolL` (`src/types/device.ts:122-127`).
  - **Limite iOS Safari PWA:** `navigator.bluetooth` e `undefined` su iOS/iPadOS Safari e PWA installate. Alla riga 711 di `BleContext.tsx`, quando `isSimulatorActive === false` su iOS, `startScan` esegue un timeout simulato di 1500ms e ritorna senza emettere alcun banner di incompatibilita WebKit.
  - **Scollegato nell'app live:** `BleStatusPill.tsx:80-95` non legge `connectionError` ne `isBleAllowedForTier`; nel test browser reale (`08-live-ui-ux-browser-audit.md:41`), i bottoni *"Connetti"*, *"Avvia Simulatore 10 Hz"* e *"Genera Ripetizione VBT Mock"* non producono cambio di stato visibile e `AnalysisView` ignora `useBle()`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `BleContext.tsx` (1.316 righe) contiene gia UUID GATT reali (`00002a37`, `00002a63`, `00002ad2`, `77010002-...`, `77020002-...`), validazione SI ADR-03 e simulatore 10 Hz; va riusato da `TASK-025` e `TASK-040` evitando riscritture.
- **Correzione Specifica Richiesta:**
  1. Verificare `isT7Proprietary` tramite UUID GATT proprietari + challenge crittografica server (`POST /telemetry/t7-device-handshake`), implementare `parseT7LactatePacket`, mostrare alert esplicito con fallback su iOS Safari (`!isBluetoothSupported`), e riparare il binding UI di `BleStatusPill` + `AnalysisView`.

---

### Macro-Sezione 2: Global Navigation Shell & Apple-Grade UI System (Layer 1) — `TASK-007`..`TASK-009`

#### `TASK-007`: Apple-Inspired Global Navigation Shell (`[x]` in Roadmap | Dipendenze: nessuna dichiarata)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Overlap Header Mobile (`< 1024px`):** `GlobalHeader.tsx:79-101` va su 2-3 righe sotto `1024px` (su `390x844` raggiunge `100.55px`..`140px`), ma `GlobalNavigationShell.tsx:26,176` applica un `paddingTop` fisso di `calc(64px + env(safe-area-inset-top, 0px))`, coprendo i contenuti sottostanti.
  - **Touch Target `< 44x44px`:** Pulsante profilo (`36x36px` in `GlobalHeader.tsx:19,178-179`), `TierBadgeSwitcher` (`minHeight: 32px`), `BleStatusPill` (`minHeight: 32px`), `ContextSelectorDropdown` (`minHeight: 40px`).
  - **Bug UI verificati nel browser reale:** Pulsante Profilo (`onProfileClick` non passato da `App.tsx:249`) e no-op silenzioso; footer del popover `TierBadgeSwitcher` resta hardcoded su `Max Atleti: 1 / Export Excel: Bloccato / silo1_consumer` anche passando a Tier 2/3 (`08-live-ui-ux-browser-audit.md:34`); `ContextSelectorDropdown` resta abilitato in Tier 1 mostrando `"Squadre (0)"`; sfondo popover eccessivamente semitrasparente.
  - Template Roadmap privo di campi `Dipendenze` / `Vincoli`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - La shell e gli hook WAI-ARIA (`useDismissiblePopover.ts`, `aria-activedescendant`, safe-area iOS) sono gia implementati e vanno mantenuti, correggendo CSS/dimensioni.
- **Correzione Specifica Richiesta:**
  1. Usare `ResizeObserver` / CSS variabile dinamica per sincronizzare `--t7-header-height` su `<main>`, portare tutti i bottoni interattivi a `>= 44x44px`, nascondere tab `"Squadre (0)"` in Tier 1, rendere dinamico il footer di `TierBadgeSwitcher` e opaco il backdrop popover, cablare `onProfileClick` verso `#profilo`.

#### `TASK-008`: Adaptive Multi-Tier Navigation Bars (`[x]` in Roadmap | Dipendenze: nessuna dichiarata)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Disabilitata in produzione:** `src/App.tsx:249` passa `<GlobalNavigationShell showNavigation={false}>`, rendendo `SidebarNav`, `BottomNav` e `TierUpgradeModal` completamente **non montate a runtime** (`0` rendering nell'app live).
  - **Bypass Gating nella Nav Custom di `App.tsx`:** L'app live renderizza una navbar custom a 6 tab priva di controllo `isModuleAllowed()`, permettendo a Tier 1 di accedere a `#rag` (Tier 3) e `#analisi` VBT avanzata.
  - **Overflow Mobile (`390px`):** La `.bottom-nav` custom di `App.tsx:304-326` raggiunge `415.26px` su viewport `390px`, troncando `"Preferiti"` in `"Prefe..."` e disallineando le etichette su 2 righe.
  - **Drift `CANONICAL_MODULES` (`navigation-config.tsx:66-134`):** Definisce 7 voci accorpando erroneamente Libreria Fonti (Tier 1) e AI Studio/RAG (Tier 3) sotto `id: 'community'` (`requiredTier: 'tier2'`), escludendo `sources`, `rag`, `roster`, `calendar`, `inbox`, `onboarding`.
  - **Errore nello Sprint Log:** `IMPLEMENTATION_ROADMAP.md:849` attribuisce `TASK-008` a `faece7b` invece che a `27fb205`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `SidebarNav.tsx`, `BottomNav.tsx` e `TierUpgradeModal.tsx` (incluso focus-trap completo alle righe 68-119) sono codice di alta qualita pronto all'uso.
- **Correzione Specifica Richiesta:**
  1. Riallineare `CANONICAL_MODULES` ai moduli effettivi + `AppModuleId`, impostare `showNavigation={true}` in `src/App.tsx:249`, eliminare la nav custom duplicata in `App.tsx` e aggiornare il commit hash nello Sprint Log (`27fb205`).

#### `TASK-009`: Standard 4-State UI Infrastructure (`[x]` in Roadmap | Dipendenze: `TASK-007`, `TASK-008`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Obiettivo disatteso sulle viste attive:** Il criterio *"Nessuna pagina dell'app priva di gestione esplicita per i 4 stati"* (`IMPLEMENTATION_ROADMAP.md:127`) non e rispettato: `ViewStateContainer`, `EmptyState`, `LoadingSkeleton` e `ErrorFallback` hanno **zero import** nelle 6 viste attive (`CatalogView`, `ProgrammingView`, `AnalysisView`, `SourcesView`, `RagView`, `FavoritesView`) e sono usati solo nell'orfana `ControlRoomView`.
  - **Bug in `ErrorFallback.tsx:174-201`:** `handleRetryClick` invoca `await Promise.resolve(onRetry())` e incrementa incondizionatamente `retryAttempts` + avvia cooldown alle righe 194-200 anche quando `onRetry()` ha successo (se il parent non smonta prima `ErrorFallback`).
  - **Disallineamenti in Roadmap:** L'Indice a riga 16 segna ancora `TASK-009 [ ]` in contrasto con riga 112 `[x]`; riga 127 cita `tests/layout-shell.test.ts` invece di `tests/ui-states.test.ts`.
  - `ErrorBoundary.tsx:61-62` fa `localStorage.clear(); sessionStorage.clear();` lasciando eventuali IndexedDB sporchi (`t7_rag_db`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Componenti ben fatti con animazioni GPU (`translate3d`) e sanitizzazione anti-`undefined`/`NaN` (`ui-state-utils.ts`); vanno adottati come wrapper standard in tutte le feature view.
- **Correzione Specifica Richiesta:**
  1. Avvolgere le 6 viste esistenti con `ViewStateContainer`, correggere `handleRetryClick` in `ErrorFallback.tsx` affinche resetti/non incrementi il contatore su risoluzione positiva, e correggere TOC riga 16 + test ref riga 127 in `IMPLEMENTATION_ROADMAP.md`.

---

### Macro-Sezione 3: Home Control Room, Identity & Onboarding Multi-Tier (Colonna 1 / Flow 1A, 1B, 1C + Home) — `TASK-010`..`TASK-013`

#### `TASK-010`: Home Dashboard & Control Room Cockpit (`[x]` in Roadmap | Dipendenze: `TASK-005`, `TASK-007`, `TASK-009`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Completamente orfana in produzione:** `ControlRoomView` (`src/features/home/`) ha **0 import in `src/App.tsx`**; all'apertura dell'app l'utente atterra su `DEFAULT_ACTIVE_TAB = 'catalog'` (`App.tsx:39`).
  - **Dati statici e scope errato:** `DEMO_MICROCYCLE_SLOTS` (`home-mock-data.ts:229-290`) usa date hardcoded (`'25 Nov'..'29 Nov'`) e `isToday: true` statico su `'Sab 28 Nov'`; `MicrocycleCalendarWidget` viene mostrato anche in Tier 1 Consumer nonostante la periodizzazione MD-X sia esclusiva Tier 3 (`FLOW-3C`).
  - Callback di navigazione (`onNavigateModule`, `onStartSession`, `onInspectCard`) prive di cablaggio verso un router reale.
  - Indice Roadmap riga 17 segna ancora `TASK-010..TASK-013 [ ]` in contrasto con riga 133 `[x]`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `ControlRoomView`, `TeamHealthAlertsBanner` (gating fail-closed `isAuthorizedForTeamAlerts`), `buildShareableT7Summary` (allowlist privacy anti-leak EMR/ACWR) e `CertifiedT7CardsHistory` vanno promossi a primitive condivise riusate da `TASK-016`, `TASK-020` e `TASK-039`.
- **Correzione Specifica Richiesta:**
  1. Cablare `ControlRoomView` come landing view `#home` / `#cockpit` in `src/App.tsx`, nascondere `MicrocycleCalendarWidget` in Tier 1, rendere dinamiche le date della settimana corrente e aggiornare l'Indice Roadmap riga 17.

#### `TASK-011`: Consumer Onboarding, Codice Azienda & Anamnesi Base (`FLOW-1A #01` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-004`, `TASK-009`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Contraddizione PAR-Q+ Blocco vs Caution Mode:** La Roadmap (riga 169) impone il blocco con alert su risposte positive, mentre `01-software-1-flow-1a-consumer-onboarding.md` (righe 73, 131, 204) specifica **nessun blocco**, bensi transizione a `MEDICAL_CAUTION` (`cautionMode: true`, `Low-Impact Shield`, esclusione `AXIAL_HIGH_LOAD`).
  - **Rischio Bypass Barriera Sanitaria Movely (`Codice Azienda`):** `19-software-companion-flow-m1-movely-workplace.md:10,52,404-406` vieta a Movely di ospitare o ricevere dati clinici/PAR-Q+. Raccogliere `Codice Azienda` e `PAR-Q+` nello stesso payload senza segregazione rigorosa verso `movely_organizations` espone a contaminazione GDPR Art. 9 verso il datore di lavoro.
  - **Omissioni rispetto a `FLOW-1A`:** Mancano il bivio `AUTH_FORK` (Login 1-tap WebAuthn/OAuth vs Registrazione), l'Age Gate `>= 18`, i parametri antropometrici/BMR (`SRV_BMR_CALC` server-side), e i consensi granulari distinti GDPR Art. 6 vs Art. 9 vs `optInResearchWarehouse`.
  - **Irrealizzabilita client-only:** Turnstile, Argon2id, SMS OTP Twilio, hash clickwrap probatorio con `ip_address INET` e BMR server-side richiedono backend (`AuthContext` + `apiClient`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare le 119 condizioni in `src/data/conditions/*.ts` e `analyzeRiskProfile` (`src/logic/risk-analyzer.ts`) per mappare i "dolori articolari pregressi", `ViewStateContainer` (`TASK-009`) e `SyncQueueService` (`TASK-003`).
- **Correzione Specifica Richiesta:**
  1. Aggiungere dipendenza da `TASK-010B` (`AuthContext`) e `TASK-010C` (`apiClient`), allineare `PAR-Q+` al `MEDICAL_CAUTION` di `FLOW-1A`, segregare il flusso `Codice Azienda` dal payload PAR-Q+, e correggere `'companion_movely'` in `src/types/tier.ts`.

#### `TASK-012`: Pro Coach Onboarding, ATECO & Setup Fiscale Anti-Frode (`FLOW-1B #07` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-004`, `TASK-011`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa da `TASK-011`:** Un professionista P.IVA Tier 2 non deve completare l'onboarding Consumer B2C.
  - **Errori normativi Albi & Art. 348 c.p. (riga 177):** Manca **`FNOMCEO`** (Medici, pur presenti in `tier.ts`), **`ONB`** e obsoleto (sostituito da **`FNOB`**), **`FNOFI`** e autonomo da `TSRM-PSTRP`, e **ORCID ID** e un identificativo accademico che **non abilita** ad attivita sanitarie o fiscali P.IVA.
  - **Frode facilmente aggirabile client-side:** La sola regex P.IVA/VIES in browser e superabile con qualunque P.IVA pubblica; mancano `INI-PEC Two-Way OTP`, `Stripe Identity 3D`, `Stripe Connect IBAN`, `Polizza RC` e stato `PRO_SANDBOX` previsti in `FLOW-1B` (`07-...md:59-69`).
  - **Contraddizione Max Atleti & Silo:** `07-...md:22` dichiara *"portafoglio clienti illimitato"*, ma `TASK-012:179` impone `MAX_PRO_ATHLETES_LIMIT = 50`; `schema-prisma-silo1-social.prisma` e `DataSiloPartition` in `src/types/tier.ts` mancano di `silo1_pro`, `pro_profiles` e `compliance_dossiers`.
  - **CORS & Backend:** API VIES UE, AdE, INI-PEC, registri FNOFI/FNOB/FNOMCEO/TSRM-PSTRP, ORCID OAuth e Stripe non sono invocabili direttamente dal browser.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Non ridefinire `MAX_PRO_ATHLETES_LIMIT = 50`: `src/types/tier.ts:68` esporta gia `MAX_ATHLETES_TIER2 = 50`. Riusare `canHoldClinicalLicense` e `NUTRITION_PRESCRIPTION_ROLES` (`TierContext.tsx` / `tier.ts`).
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza da `TASK-011` (far dipendere da `004, 009, 010B, 010C`), aggiornare l'elenco Albi (`FNOMCEO`, `FNOFI`, `FNOB`, `TSRM-PSTRP`), confinare ORCID alla sola ricerca non clinica, definire `silo1_pro` in `tier.ts` e Prisma, e spostare le verifiche KYC/PEC/VIES sul BFF server.

#### `TASK-013`: Enterprise Bunker Onboarding, SAML/KMS & Censimento Organico RBAC (`FLOW-1C #13` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-004`, `TASK-012`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa da `TASK-012`:** In `07-...md:214` il KYB societario di Tier 3 sostituisce integralmente la verifica P.IVA individuale Tier 2; inoltre omette proprio lo step iniziale obbligatorio `POST /api/v1/enterprise/kyb-verify` (REA, UBO, visura camerale).
  - **Disallineamento Ruoli nel Censimento (`RosterCensusImportTable`):** La task elenca Staff Medico, Head S&C, Preparatore, Fisioterapista, Video Analyst, Nutrizionista, Rosa Giocatori, ma `schema-prisma-silo2-bunkers.prisma:17-24` (`ClubStaffRole`) **non contiene `NUTRITIONIST` ne `ADMIN`**.
  - **Limiti Browser & Security Theater:** SAML 2.0 (`POST /saml/consume`), mTLS X.509 (socket-level, incompatibile con JS e instabile su iOS Safari PWA standalone), FIDO2 Relying Party challenge/attestation, Cloud KMS e WORM audit non possono funzionare in browser client-only; simularli senza chiara etichetta `SIMULATED_LOCAL_PREVIEW` genera falsa sicurezza.
  - Manca la gestione dell'`optInResearchWarehouse` (Silo 3) durante il censimento massivo atleti.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `exceljs` (`package.json`) e `src/parser/{file-readers,header-mapper}.ts` per l'import CSV/XLSX in `RosterCensusImportTable`, e `ALLOWED_ROLES_BY_TIER` / `CLINICAL_STAFF_ROLES` (`TierContext.tsx`) per `MultiStaffRbacMatrix`.
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza da `TASK-012`, aggiungere `KYB Verify` step e campi `NUTRITIONIST` / `ADMIN` in `ClubStaffRole` (Prisma Silo 2), delegare SAML/FIDO2/KMS a `TASK-010B` (Auth BFF) e definire lo schema template CSV/XLSX del censimento.

---

### Macro-Sezione 4: Gestione Roster, Cartella Clinica & Comunicazioni Interne — `TASK-014`..`TASK-016`

#### `TASK-014`: Roster Management, Cartella Clinica EMR & Semaforo RTP (`[ ]` in Roadmap | Dipendenze: `TASK-005`, `TASK-013`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Errore DAG bloccante per Tier 2:** Dipendere da `TASK-013` (Tier 3 KMS) blocca Coach/Fisioterapisti Tier 2 (`MAX_ATHLETES_TIER2 = 50` e `Semaforo RTP` in Glossario riga 1858).
  - **Esposizione GDPR Art. 9 nel Thin Client:** Se i referti EMR arrivano nello stato React o IndexedDB del client e vengono nascosti solo via UI in `AthleteMedicalRecordDrawer.tsx`, qualsiasi coach puo leggerli in DevTools/Storage. Serve proiezione API separata (`AthletePublicRosterSummary` vs `MedicalRecordRestricted`).
  - **3 Colori vs 4 Stati & Simbolo Inesistente:** Il semaforo a 3 stati (`Verde/Giallo/Rosso`) non e mappato sui 4 stati di `AthleticAvailabilityStatus` in `src/types/athlete.ts:15` (`fit`, `caution`, `rehab`, `injured`) ne sulle 5 `RtpPhase`. Inoltre riga 217 cita `ImpactCalculator`, simbolo inesistente in `src/` (il modulo reale e `risk-analyzer.ts`).
  - **Contaminazione Dati & Albi:** `RosterListView` mescola `stato contrattuale` con vista clinica (vietato da `13-...md:22`: medico non vede contratti, coach non vede EMR). La lista albi clinici a riga 226 esclude `FNOB` (`clinical_nutritionist`) e `sports_doctor`. Manca lo schema Prisma EMR per fisioterapisti Tier 2 su Silo 1 Pro.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `useAthleteContext()`, `AVAILABILITY_COLORS` / `TACTICAL_ROLE_LABELS` (`ContextSelectorDropdown.tsx`), `clinicalConditions` (`src/data/conditions/`), `analyzeRiskProfile` (`src/logic/risk-analyzer.ts`) e `ViewStateContainer`.
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza da `TASK-013` (dipendere da `004, 005, 009, 010B`), separare gli endpoint/store EMR con RLS server-side, definire `MedicalRecord` / `InjuryEvent` in `src/types/`, mappare i 4 stati ai 3 colori semaforo e sostituire `ImpactCalculator` con `risk-analyzer.ts` / `POST /clinical/triage-impact`.

#### `TASK-015`: Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata Staff/Atleta (`[ ]` in Roadmap | Dipendenze: `TASK-004`, `TASK-014`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenze fantasma non tipizzate:** Consuma eventi da moduli successivi (`TASK-018/025` video, `023` PVT, `028` HRV, `023/038` Red Flags, `019/035` doppia firma Vault) senza definire un contratto eventi astratto (`NotificationItem`, `ApprovalRequest<T>`).
  - **Conflitto E2EE vs WORM Audit (`FLOW-1C`):** La chat privata cifrata va chiarita come TLS-in-transit + KMS-at-rest + audit WORM server-side per Tier 3 (una E2EE client-side pura romperebbe il log legale WORM del club), e in single-session senza auth multi-account `DualSignApprovalCard` non puo verificare due firmatari distinti.
  - **Limiti iOS Safari Push:** Web Push su iOS richiede `>= 16.4` **e installazione PWA in Home Screen (`standalone`)** con permesso su user gesture; la messaggistica real-time richiede WebSocket/SSE non presenti nel frontend puro.
  - Manca `useCommunications` / `InboxApprovalsPanel` in `TASK-043` (task orfana dal router).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Unificare i contatori di alert con `TeamHealthAlertsBanner` e `computeRosterAlertCount` (`navigation-config.tsx:154-167`); usare `SyncQueueService` (`TASK-003`) per accodamento offline e collegare VIP Priority Inbox di `FLOW-TS2`.
- **Correzione Specifica Richiesta:**
  1. Definire interfacce eventi condivise in `src/types/`, imporre blocco canali di gruppo in Tier 2 (solo 1:1), chiarire modello KMS+WORM vs E2EE, prevedere fallback polling/in-app su iOS non standalone e registrare la rotta `#comunicazioni` in `AppModuleId`.

#### `TASK-016`: Calendario & Pianificazione Stagionale (`[ ]` in Roadmap | Dipendenze: `TASK-010`, `TASK-014`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Blocco indiretto Tier 1 & Tier 2:** Essendo legato a `TASK-014 -> TASK-013`, blocca appuntamenti 1:1 Tier 2 e sync Control Room Tier 1 dietro Enterprise KMS.
  - **Sovrapposizione modelli:** `TASK-010` ha gia creato `MicrocycleDaySlot` in `home-mock-data.ts`, mentre i macrocicli 24/52 settimane nascono in `TASK-021`/`022`. Mancano comportamento Tier 1 Consumer, gestione fuso orario/DST (`Europe/Rome` vs `UTC`), collisioni slot Tier 2 e privacy cross-cliente in studio P.IVA.
  - **HTML5 Drag-and-Drop incompatibile con iOS Touch (`riga 262`):** `draggable="true"` / `ondragstart` non funziona su iOS Safari touch ed e inaccessibile da tastiera WCAG 2.1.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Promuovere `MicrocycleDaySlot` e `DailyWorkoutPlan` da `home-mock-data.ts` a `src/types/calendar.ts` condiviso tra `ControlRoomView`, `SeasonCalendarView` e `ProgrammingView`; riusare `STORE_WORKOUT_SESSIONS` (`microcycleDay?: string` gia presente in `src/services/storage/types.ts:50`).
- **Correzione Specifica Richiesta:**
  1. Sostituire DnD HTML5 nativo con controlli espliciti di spostamento in `ScheduleSessionModal` (e/o `PointerEvents`), definire vista Tier 1 e privacy slot Tier 2, e sbloccare `TASK-014` da `TASK-013`.

---

### Macro-Sezione 5: Catalogo Esercizi & Avatar 3D Multi-Tier (Colonna 2 / Flow 2A, 2B, 2C) — `TASK-017`..`TASK-019`

#### `TASK-017`: Certified 3D Exercise Viewer & Biomechanics HUD (`FLOW-2A #02` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-002`, `TASK-009`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Stato non riconosciuto & `test_check.py`:** `src/data/exercises/index.ts:31-39` e `CatalogView.tsx` espongono **gia 328 esercizi** (`296` base + `32` `cli_01..cli_32`), ma `test_check.py:39-59` e `navigation-config.tsx:80` impongono esattamente `296` e non validano gli ID di `clinical-knee.ts` (dove inoltre 11 esercizi usano `'A corpo libero'` invece di `'Corpo Libero'`).
  - **Violazione Read-Only Tier 1 gia live:** `CatalogView.tsx:48,123,271-278` monta `AddExerciseModal` senza consultare `useTier()`, consentendo creazione esercizi custom in Tier 1.
  - **Dipendenze & Asset inesistenti:** `package.json` non ha `three`, `@types/three` ne decoder Draco (`draco_decoder.wasm`); nel repo ci sono **0** file `.glb`, `.mp4` o `.wasm`. Su iOS Safari il cap di ~8 contesti WebGL causa crash `webglcontextlost` senza `dispose()` rigoroso.
  - **Incoerenze dati & fallback:** `TASK-017` prevede fallback SVG 2D, mentre `FLOW-2A:144` richiede video MP4 60fps a 3 viste. `Exercise` (`src/types/exercise.ts`) manca di `assets`, `stabilizerMuscles` separato da `secondaryMuscles`, `targetDistrict`, categorie `Mobilità`/`Funzionale` e `severity` su `errors`. `MultiParamFilterBar.tsx:194` non applica il debounce `250ms` richiesto da `FLOW-2A:41`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Evitare di creare `src/features/catalog/ExerciseDetailModal.tsx`: esistono gia `ExerciseBiomechanicsModal.tsx` (416 righe, attivo, renderizza gia `errors` con `why`/`fix`) e `src/components/exercises/ExerciseDetailModal.tsx` (433 righe, orfano duplicato).
- **Correzione Specifica Richiesta:**
  1. Aggiornare `test_check.py` a `328` esercizi (inclusi `cli_01..cli_32`), bloccare `AddExerciseModal` con `!isTier1`, estendere `ExerciseBiomechanicsModal.tsx` (eliminando il duplicato legacy), aggiungere `three`/`@types/three` + Draco con `dispose()` WebGL e runtime LRU cache (no precache SW), e aggiungere `debounce 250ms`.

#### `TASK-018`: Pro Custom Video Uploader, Trimmer & AI Coach Biomechanics (`FLOW-2B #08` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-012`, `TASK-017`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Contraddizione RAG in Tier 2:** `TASK-018:292` e `FLOW-2B` citano *"RAG 70% su 322 paper PubMed"*, in contrasto diretto con **Regola 08** (righe 15, 32), `FLOW-4B`, `FLOW-5B`, `FLOW-6B` e `TASK-021:354` che vietano **NO RAG in Tier 2** (`70%` e potenza AI, non RAG vettoriale).
  - **WebCodecs incompleto & limiti iOS Safari:** `package.json` non ha demuxer/muxer (`mp4box.js`, `mp4-muxer`). WebCodecs non legge/scrive container `.mp4`/`.mov` e su iOS Safari `VideoEncoder` H.264 + AAC ha limiti HW a 1080p60. Estrazione filmstrip su 4K60 nel main thread blocca la UI.
  - **Toggle 1080p vs Modello 3D & Formati:** Un esercizio custom nuovo (`cust_ex_...`) non ha alcuna mesh 3D Draco associata (manca `baseExerciseId?: string`). `TASK-018` cita `MP4/MOV`, `FLOW-2B:192` cita `MP4/WebM`.
  - **Sicurezza & Orfana in `TASK-043`:** Il blocco 1:1 e il divieto di cross-write in Catalogo dipendono da `POST /api/v1/pro/share/athlete-1to1` (assente in OpenAPI), serve consenso GDPR Art. 9 per video atleti, e `TASK-018` e esclusa dalle dipendenze di `TASK-043`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Estendere `src/components/exercises/AddExerciseModal.tsx` (gia attivo), riusare `AthleteContext` per `OneToOneShareModal`, e condividere `VideoTimelinePrimitive` (`src/components/media/`) con `TASK-019`, `024`, `027`.
- **Correzione Specifica Richiesta:**
  1. Sostituire *"RAG 70%"* con *"AI Coach 70% server-side con grounding deterministico sui 322 metadati (NO RAG)"*, aggiungere `mp4-muxer`/`mp4box.js` (o transcoding server-side oltre `100 MB`), aggiungere `baseExerciseId?`, e supportare `.mp4`, `.mov`, `.webm`.

#### `TASK-019`: Elite Multi-Camera 4K & FEA Muscle Stress Suite (`FLOW-2C #14` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-013`, `TASK-018`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Simulatore FEA client-side impossibile + Mismatch `MPa` vs `N`:** `TASK-019:317` chiede un *"Simulatore 3D tensione fibre muscolari con scala di sforzo MPa"*, ma solver agli elementi finiti (OpenSim/FEBio) non possono girare in browser JS (`FLOW-2C` li colloca in Corsia 3 server-side). Inoltre `FLOW-2C` misura tensioni in **Newton (`N`)** e `% strain`, non in **`MPa`**.
  - **Watermark `<canvas>` bypassabile:** Un overlay DOM/canvas (`DynamicWatermarkOverlay.tsx:316`) si elimina in 2 secondi da DevTools o scaricando lo stream da Network tab; serve watermarking impresso negli segmenti HLS + DRM FairPlay/Widevine (`FLOW-2C:50,143`).
  - **Limiti iOS/Safari 4K 120fps & SMPTE:** I dispositivi mobili limitano i decoder HW a max 1-2 stream 4K simultanei (crash OOM oltre), `<video>` non legge timecode SMPTE nativi ne espone 120fps su schermi/WebKit cappati a `60Hz` (`requestAnimationFrame`).
  - **Sfasamento con `FLOW-2C` & `TASK-043`:** Mancano i file target per *Telestrator vettoriale WebGL*, *Batch Upload 30 atleti* e *Club Workgroups* richiesti da `FLOW-2C`; `DualSignApprovalWorkflow` richiede FIDO2 server-side su 2 account distinti + RLS Art. 9; `TASK-019` non e inclusa in `TASK-043`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Estendere il viewer Three.js di `TASK-017` con un layer vertex-color per heatmap FEA pre-calcolate dal server, e condividere la timeline con `TASK-018`/`027`.
- **Correzione Specifica Richiesta:**
  1. Ridefinire `FeaStressVisualizer3D.tsx` come viewer passivo di heatmap pre-calcolate server-side (supportando sia `N` sia `MPa`), limitare `MultiCamera4KPlayer` a max 2 stream 4K (o proxy 1080p) sincronizzati via `requestVideoFrameCallback`, qualificare il canvas watermark come solo deterrente UI complementare al DRM HLS server, e aggiungere `BatchMultiAthleteUploader`, `ClubWorkgroupsManager`, `VectorTelestratorOverlay`.

---

### Macro-Sezione 6: Programmazione, Workout Player & Readiness (Colonna 3 / Flow 3A, 3B, 3C) — `TASK-020`..`TASK-023`

#### `TASK-020`: Base Workout Player, PR Live Tracking & Card Certificata T7 (`FLOW-3A #03` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-003`, `TASK-017`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Contraddizione AI Tier 1:** `TASK-020:343` vieta *"Nessuna connessione a data analisi o AI"*, mentre `FLOW-3A` (`03-...md:30,43,53,77,104,133,221`) e `Registry:94` prevedono `AI Generic Summarizer` (*"Spiegazioni AI generiche"*).
  - **Edge cases matematici & timer background:** `PersonalRecordDetector.ts` non gestisce esercizi isometrici/a tempo (`reps: '30s'` come in `cli_01..cli_32`, che genererebbero `NaN`) o a corpo libero (`weightKg = 0`). `WorkoutRestTimer.tsx` con `setInterval` nel main thread si congela su schermo bloccato iOS (serve Web Worker + `targetEndEpochMs - Date.now()`). `AudioContext` su iOS parte `suspended` se non sbloccato su gesto sincrono e non suona in background.
  - **Dipendenza PDF mancante:** `ReadOnlyPdfExport.ts` non ha librerie PDF (`jspdf`/`pdf-lib`) in `package.json`; `src/logic/pdf-exporter.ts` usa `window.open`/`window.print()` che fallisce in PWA standalone iOS.
  - **Gating mancante in `ProgrammingView.tsx`:** Oggi `ProgrammingView.tsx:21` monta sempre `WorkoutWizardView` (Tier 2 con 119 patologie ed export Excel!) anche per utenti Tier 1. Mancano il dataset schede pre-confezionate in `src/data/` e la modalita *Workout Libero* (`FLOW-3A:44`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/services/storage/types.ts:31-61` definisce gia `STORE_WORKOUT_SESSIONS`, `WorkoutSessionRecord`, `WorkoutSetRecord`; `src/features/home/home-mock-data.ts` e `CertifiedT7CardsHistory.tsx` definiscono gia `CertifiedT7Card`, `ShareableT7Summary` e `buildShareableT7Summary` (allowlist anti-leak).
- **Correzione Specifica Richiesta:**
  1. Allineare `TASK-020` e `FLOW-3A` (consigliato: testi statici pre-redatti nei preset JSON per garantire funzionamento offline 0 AI), aggiungere `jspdf` (o `Engine 5`), riusare `IndexedDBService` e `buildShareableT7Summary`, inserire Tier-switch in `ProgrammingView.tsx`, e correggere `companion_together` in `src/types/tier.ts` per il bridge `FLOW-TS1`.

#### `TASK-021`: Anamnestic 6-Month Periodization & Triage 119 (`FLOW-3B #09` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-012`, `TASK-020`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Bug clinico grave gia in `src/`:** `src/logic/periodization.ts:397` chiama `classifyExercises(allExercises, [])` passando un **array vuoto `[]`**, e `useWorkoutWizard.ts:193-204` non passa `selectedConditions`: **nessuna delle 119 patologie viene filtrata oggi**. Inoltre `periodization.ts:583` fa fallback su tutto `allExercises` (inclusi gli esclusi!) se `availablePool` e vuoto.
  - **Durata 6 mesi / -40% scarico non implementati:** `periodization.ts:415-535` ha sempre 6 fasi fisse da **12 settimane** ($3+1+3+1+3+1$) ignorando `durationWeeks` (fino a 24 settimane), e `session-builder.ts` usa sempre `DEFAULT_SETS = 3` senza calo `-40%` nello scarico; inoltre hardcoda solo 9 esercizi `cli_*` per qualunque patologia non sportiva e scarta `'A corpo libero'` (11 esercizi in `clinical-knee.ts`).
  - **Violazione `ADR-01` & Art. 348 c.p. / GDPR Art. 9:** Colloca `src/logic/anamnestic-triage-engine.ts` nel client React e consente a PT non sanitari di effettuare triage su patologie `neurologiche`/`post_chirurgiche`/`sistemiche` senza guardia `isClinicalStaff(role)`.
  - **0 DOI & `.docx` mancante:** `src/data/sources.ts` ha **0 campi `doi`** (`321` URL PubMed); `package.json` manca di `docx`; `FLOW-3B` contraddice se stesso citando `ExcelJS/PDFKit` (riga 54), `Openpyxl` Python (righe 91, 115) e `MultiFormatExporter.ts` client (`TASK-021:360`). Il formato "Notes" non e definito.
  - **Errori minori:** Chiama *"cutoff binario"* una classificazione ternaria (`EXCLUDED`/`ADAPTED`/`AVAILABLE`), e contiene il typo `MacrocylePeriodizationView.tsx` (riga 358).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/logic/risk-analyzer.ts` (222 righe), `src/logic/excel-exporter.ts` (809 righe, `protected: false`), `src/components/wizard/WorkoutWizardView.tsx` (1459 righe) e `useWorkoutWizard.ts` esistono gia: `anamnestic-triage-engine.ts` e una duplicazione integrale.
- **Correzione Specifica Richiesta:**
  1. Riparare subito `periodization.ts:397` + `583` e `session-builder.ts` (passare `selectedConditions`, errore esplicito se pool vuoto, scalare `4..24` settimane con `-40%` volume in scarico, rimuovere hardcoding solo-ginocchio), spostare il triage dietro `POST /api/v1/clinical/triage-impact` (`ADR-01`), applicare RBAC `isClinicalStaff`, aggiungere `docx` (o `Engine 5`), popolare `doi` in `sources.ts` e correggere il typo `MacrocyclePeriodizationView.tsx`.

#### `TASK-022`: Team Microcycle MD-X, Coach Style Cloning & 52-Week Season (`FLOW-3C #15` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-013`, `TASK-021`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **MD-X troppo rigido & Split Titolari/Riserve vago:** Gestisce solo settimane a 1 partita (`MD-4..MD+2`), ignorando collisioni in settimane a 2-3 gare (es. `MD+1 / MD-2` sovrapposti). Non definisce la soglia minuti (`>= 60` o `>= 45 min`) per separare Titolari vs Riserve compensative.
  - **Mancanza vincolo clinico RTP (Art. 348 c.p.):** `RtpRehabProtocolPlanner.tsx` non impone approvazione congiunta / RBAC `isClinicalStaff(role)` per avanzamento fasi RTP.
  - **Rischio IP Style-Cloning & Omissioni `FLOW-3C`:** `CoachStyleCloningCard.tsx` deve poggiare su `Silo 2 KMS` (`coach_methodology_embeddings` server-side), mai su `src/rag/vector-store.ts` locale (`ADR-01`). Mancano nei file target il **Chatbot 24/7** e il **Workout Player Elite** previsti da `FLOW-3C:34,48,59,141`. Un planner DOM `52 settimane x 30 atleti` (~10.000 celle) senza virtualizzazione degrada iPad/Safari.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `MicrocycleCalendarWidget.tsx`, `MicrocycleDaySlot`, `RtpPhase` (`src/types/athlete.ts`, `home-mock-data.ts`) e i pattern UI di `src/features/rag/StructuredAnswerCard.tsx` collegati a `apiClient` Silo 2.
- **Correzione Specifica Richiesta:**
  1. Aggiungere regole per settimane congestionate, `MINUTES_STARTER_THRESHOLD`, firma/RBAC `isClinicalStaff` su RTP, virtualizzazione griglia 52 settimane, proxy server Silo 2 per Style-Cloning e integrazione del drawer Chatbot 24/7.

#### `TASK-023`: Readiness Section — I 6 Pilastri Metodologici (`FLOW-3C #15` - Tier 3 ONLY) (`[ ]` in Roadmap | Dipendenze: `TASK-006`, `TASK-022`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Autocontraddizione `ADR-01` nella stessa task:** Righe 398-399 creano `RobustZScoreEngine.ts` e `TwoPhaseInjuryRiskModel.ts` in `src/features/readiness/`, mentre riga 404 richiede *"Algoritmi predittivi protetti server-side (ADR-01)"*.
  - **Singolarita `MAD = 0` & Cold-Start `< 28` giorni:** Nella formula $Z = (x - \text{mediana}) / (1.4826 \times \text{MAD})$, se $\ge 50\% + 1$ campioni sono uguali (frequente su lapsus PVT `= 0`, ore di sonno intere o wellness `1..5`), `MAD = 0` produce `NaN` / `±Infinity`. Con `N < 7` (nuovi acquisti/rientri) Z-score e instabile. Manca inoltre la normalizzazione di segno (`+Z` RT peggiora vs `+Z` HRV migliora).
  - **4 conflitti con `src/types/readiness.ts`:** (1) `DecoupledSubScores` ha **5** campi invece di **4**; (2) `TASK-023` usa soglia lapsus `500 ms` (PVT 10 min) vs `PVTB_LAPSE_THRESHOLD_MS = 355` (PVT-B 3 min, gia in `readiness.ts:10`); (3) `TASK-023` duplica costanti (`PVT_DURATION_MS`, `MAD_FACTOR`, `ROLLING_WINDOW_DAYS`) gia presenti in `readiness.ts:13-17`; (4) `readiness.ts:74` riporta `70%` su un modulo Tier 3 (`100%`). Inoltre `ISI` in `TASK-023` e `2000-10000 ms` vs `1000-4000 ms` in `FLOW-3C:122`.
  - **Impossibilita "timing PVT sub-millisecondo" in browser:** Safari WebKit arrotonda `performance.now()` a `1 ms` (anti-Spectre), i touch panel campionano a 60-120Hz (`8.33-16.67 ms`) e i tab in background sospendono `setTimeout` falsando gli ISI.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `src/types/readiness.ts` (previa correzione dei 4 conflitti), `ACWR_HIGH_RISK_THRESHOLD = 1.50` / `READINESS_ALERT_THRESHOLD = 65` / `isCalibratingBaseline` (`home-mock-data.ts`) e `TeamHealthAlertsBanner.tsx`.
- **Correzione Specifica Richiesta:**
  1. Spostare `TwoPhaseInjuryRiskModel` e calibrazione Z-score sul server `Corsia 3` (mantenendo in `src/` solo acquisizione PVT-B, viste e DTO), gestire `MAD === 0` (fallback `1.2533 * MeanAD` -> `0`) e `samples.length < 7` (`CALIBRATING_BASELINE`), allineare `readiness.ts` ai 4 domini + `355 ms` + ISI `1000-4000 ms`, e sostituire "sub-millisecondo" con acquisizione `rAF` + `pointerdown.timeStamp` + invalidazione su `visibilitychange`.

---
### Macro-Sezione 7: Data Analisi, Video Biomeccanica, VBT & Telemetria (Colonna 4 / Flow 4A, 4B, 4C) — `TASK-024`..`TASK-029`

#### `TASK-024`: Determinist Goniometer & Angle Extraction (`FLOW-4A #04` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-002`, `TASK-009`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Ambiguita geometrica vs clinica:** `arccos((u · v)/(|u||v|))` calcola l'angolo incluso (es. `180°` = ginocchio esteso), mentre la goniometria clinica misura spesso la flessione (`180° - theta`, `0°` = esteso) e la dorsiflessione caviglia rispetto a `90°`. Senza selettore `INCLUDED_ANGLE | FLEXION_COMPLEMENT`, i valori sono fraintesi.
  - **Singolarita numeriche & parallasse 2D:** `u·v/(|u||v|)` in IEEE-754 puo restituire `1.0000000000000002` producendo `Math.acos(...) = NaN`; mancano clamping `[-1, 1]`, soglia minima lunghezza segmento in pixel e lock `videoWidth/videoHeight` per evitare distorsioni CSS su canvas.
  - **Fallacia stepping su HTML5 `<video>` VFR:** Video iPhone/Android sono Variable Frame Rate (VFR) con B-frame; `video.currentTime += 1/30` su iOS Safari non e frame-accurate (snappa ai keyframe). Serve `requestVideoFrameCallback()` + normalizzazione `PointerEvents` (`touch-action: none` + `devicePixelRatio`).
  - **Drift documentale:** `04-...md:132-160` definisce `POST /api/v1/analysis/angles-calculate` (assente in `api-contracts-spec.json`) e mostra `118.4°` vs `154°` intero senza spazio in `biomechanics-video-analysis-spec.md:151`. Il capitolato accetta anche immagini statiche (`.jpg`/`.png`), non citate in `TASK-024`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `sanitizeNumeric`, `clampToRange`, `formatAngle` (`src/utils/metrology-guard.ts`, `number-format.ts`), `IndexedDBService` (`TASK-003`) per storico locale senza caricare bytes video, ed estrarre `useVideoFrameStepper` + overlay 3-marker in `src/components/media/` per il tasto `ANGLE` di `TASK-027`.
- **Correzione Specifica Richiesta:**
  1. Aggiungere clamp `[-1, 1]` + `AngleConvention` in `TrigonometricAngleEngine.ts`, implementare `useVideoFrameStepper` con `requestVideoFrameCallback` + supporto `<img>`, sincronizzare solo `points_json` e `angle_degrees` (mai file video), e censire `/api/v1/analysis/angles-calculate` in `api-contracts-spec.json`.

#### `TASK-025`: AI 70% Real-Time Live Camera & T7 Wearable BLE (`FLOW-4B #10` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-006`, `TASK-024`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Invalidita fisiologica di `LactateThresholdEstimator.ts`:** Wearable BLE non invasivi (HR/IMU/ottici) **non misurano lattato ematico (`mmol/L`)**. Le soglie fisse `2.0` e `4.0 mmol/L` richiedono campioni capillari reali accoppiati a carico esterno (`{ step, speedKmh, hrBpm, lactateMmol }` come in `10-...md:184-192`). Peraltro `BleContext.tsx:220-223` mappa `GATT_T7_LACTATE_SENSOR_SERVICE_UUID` su `parserKind: 'heart_rate'`, producendo solo BPM/RR e mai `bloodLactateMmolL`.
  - **Latenza fisica impossibile 1080p@60fps -> Cloud Run `< 45 ms`:** Inviare frame video 1080p60 a Cloud Run e ricevere skeleton + correzioni in `< 45 ms` su reti mobili/palestra e fisicamente irrealizzabile (RTT + encode + inferenza). Inoltre manca qualsiasi libreria CV/Pose in `package.json` (`@mediapipe/tasks-vision`, `onnxruntime-web`, `@tensorflow/tfjs`).
  - **Limiti iOS Safari PWA & Spoofing BLE:** Web Bluetooth non esiste su iOS/iPadOS Safari PWA; `BleContext.tsx:318-339` identifica dispositivi T7 solo tramite `name.includes('t7')` (facilmente spoofabile); `1080p @ exact: 60` genera `OverconstrainedError` su camere mobili a 30fps.
  - **Bug GDPR in `10-...md:219` & DB Isolation:** La tabella resilienza di `10-...md` suggerisce di auto-selezionare il primo atleta su errore `403 ERR_BROADCAST_FORBIDDEN`, un grave rischio privacy GDPR Art. 9. Mancano in `api-contracts-spec.json` tutte le route `live-session`, `wearable-t7/lactate`, `share-1to1`, `t7-device-handshake`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `useBle()` (`BleContext.tsx`), `T7_PROPRIETARY_SERVICES`, `LactateAnalyzerTelemetryFrame` (`src/types/device.ts:122-132`) e `TIER_PERMISSIONS_MATRIX` (distinguendo Tier 2 `70%` / `1:1` / T7-only da Tier 3).
- **Correzione Specifica Richiesta:**
  1. Eseguire estrazione landmark 2D on-device via `@mediapipe/tasks-vision` in Web Worker (inviando solo JSON leggeri al server AI 70%), correggere `parseT7LactatePacket` + handshake crittografico GATT in `BleContext.tsx`, aggiungere banner fallback iOS Safari, richiedere input `lactateMmol` reali (o etichettare HR proxy come non calibrato), e bloccare l'invio su `403` senza auto-selezione.

#### `TASK-026`: Universal VBT & Profilo Forza-Velocita (`CAPITOLATO M05` - Tier 2 & Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-002`, `TASK-025`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa da `TASK-025`:** VBT e PAP operano su file CSV/XLSX ed encoder lineari (`BleContext`), non sulla Live Camera WebRTC.
  - **Violazione integrale `ADR-01` & 6 Divergenze matematiche gia in `src/`:** `src/features/analysis/useVbtAnalysis.ts` (498 righe, gia montato in `AnalysisView.tsx`) e scollegato da `src/physics/physics-engine.ts` (1124 righe) e `src/parser/` (7 file), presentando 6 bug: (1) ignora `regressionModel` (`'polynomial'`/`'auto_linear'`) eseguendo solo OLS lineare; (2) nessun filtro outlier IQR/MAD; (3) hardcoda `CONFIDENCE_T_95 = 2.447` (`df=6`) senza fattore leva $\sqrt{1+1/n+...}$; (4) calcola `sfvPercent` come `(f0_kg / 1RM - 1)*100` invece del modello Samozino su `loadAtMaxPower`; (5) usa soglie Bryan Mann fisse invece di adattarle per esercizio; (6) usa un parser CSV/XLSX fragile che rompe su virgole quotate.
  - **Bug in `src/physics/` & `PAPAnalysisView`:** `physics-engine.ts` usa `f0` in `kg` mentre `power-curve.ts:67` accetta `f0` rischiando errori di fattore `9.81x`; manca `bodyMassKg` negli esercizi a corpo libero/squat; `calculateRSI` non converte `ms` vs `s` e interpreta `2.8 cm` come `2.8 m`; `calculatePearsonCorrelation` per `n === 3` genera `ci95 = [NaN, NaN]`; `generateVBTProgression` non valida `weeks === Infinity`; `physics-engine.ts:393-397,547-551` contiene emoji vietate da Regola 01; `usePAPAnalysis.ts:101-106` usa two-sample t-test (non paired, nonostante `TASK-026` chieda paired) e non passa `pooledSD` lasciando `cohenD = undefined`.
  - **Blur Tier 2 vs Tier 3 & OpenAPI incompleto:** `TASK-026` abilita encoder terzi (`Vitruve`, `GymAware`, `ForceDecks`) in Tier 2, contraddicendo `FLOW-4B` (solo T7 in Tier 2). `api-contracts-spec.json` `/vbt/calculate-profile` manca di `regressionModel`, `outliers[]`, `mannZones[]` e di `/vbt/pap-analysis`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/physics/*`, `src/parser/*`, `src/components/pap/PAPAnalysisView.tsx` (556 righe orfane), `VbtCharts.tsx` e `BryanMannZonesTable.tsx` esistono gia: creare `UniversalEncoderParser.ts` e `PapMdcAnalysisView.tsx` da zero duplica migliaia di righe.
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza `TASK-025`, migrare i calcoli VBT/PAP su Cloud Run `Engine 1` (`POST /vbt/calculate-profile` + `/vbt/pap-analysis`) trasformando `useVbtAnalysis.ts` in Thin Client adapter (eliminando il codice duplicato divergente), aggiungere supporto `ArrayBuffer` `.xlsx` a `src/parser/file-readers.ts` (rimuovendo il drop `loadVal <= 0` e fissando `file-readers.ts:100` / `header-mapper.ts`), montare `PAPAnalysisView` in `AnalysisView` fixando `pooledSD`, risolvere i bug matematici/emoji in `src/physics/`, e restringere encoder terzi a Tier 3.

#### `TASK-027`: Kinepose Kinematic Viewport & Sprint Gait Cockpit (`FLOW-4C #16` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-024`, `TASK-025`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Impossibilita fisica senza calibrazione omografica:** Estrarre `10 M TIME (s)`, `STEP (m)` e griglia `10m..1m` da video monoculare richiede una **matrice di omografia planare $3\times 3$ calibrata su 4 punti noti a terra**, workflow totalmente assente sia in `TASK-027` sia in `biomechanics-video-analysis-spec.md`.
  - **Quantizzazione temporale `GCT`/`FLIGHT` & metriche undefined:** A `60 fps` (16.67 ms/frame), una `GCT` di `133 ms` ha incertezza `+/- 16.7 ms` (~12.5%); a `30 fps` ~25%. `biomechanics-video-analysis-spec.md:92` cita `"AVG 5% GROUND"` e `"RED: STRONG (> 8.0)"` senza definizione matematica, e alle righe 177-195 cita vecchi ID `TASK-013..023`.
  - **Limiti Browser 120fps & Watermark omesso:** `requestAnimationFrame` in Safari/iOS WebKit e cappato a `60Hz` (impossibile playback reale 120fps); l'estrazione thumbnail filmstrip lato client su 4K120 causa crash OOM su iOS Safari. Manca inoltre il Dynamic Forensic Watermark sullo stream e sullo snapshot PNG (`FilmstripTimelineScrubber`).
  - **Gap OpenAPI critico:** `api-contracts-spec.json` `/video/analyze-biomechanics` restituisce solo 4 scalari sul ginocchio e non l'array temporale dei keypoint scheletrici, fasi passo, GCT, flight time e waveform L/R.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Usare `Chart.js` (`radar` e `line`) per `SprintProfileRadarCard` e `StrideWaveformCard`, CSS `clip-path: inset(...)` GPU-composited per `SplitKinematicViewport`, `number-format.ts`, e il goniometro `TASK-024` per il tasto `ANGLE`.
- **Correzione Specifica Richiesta:**
  1. Espandere `/api/v1/video/analyze-biomechanics` con payload asincrono GPU Cloud Run (keypoint per frame, eventi touchdown/toe-off, sprite filmstrip server-side), inserire `GroundCalibrationStep` a 4 punti (con `--` se non calibrato), sincronizzare stickman via `requestVideoFrameCallback` in slow-motion `0.25x/0.5x`, e applicare watermark forense server/snapshot.

#### `TASK-028`: Team GPS/HRV Fusion, Dual-Role Weighting & Fallback Cold Start (`FLOW-4C #16` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-026`, `TASK-027`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa da `TASK-027`:** Calcolo tabellare GPS/HRV su serie temporali completamente indipendente dal viewport video Kinepose.
  - **Violazione `ADR-01` & GDPR Art. 9:** Collocare `GpsHrvFusionEngine.ts`, `DualRoleWeightingCalculator.ts` e `ColdStartBaselineFallback.ts` in `src/features/analysis/` esige di scaricare nel browser serie storiche HRV/GPS dell'intera rosa (dati Art. 9 di terzi) e viola `CAPITOLATO` (`Engine 3` server-side `/team/z-score-microcycle`).
  - **Errori statistico-fisiologici:** La correlazione bivariata raw giorno $t$ tra carico esterno GPS e HRV rMSSD mattutina dello stesso giorno e spuria (l'HRV riflette fatica autonomica cumulativa/lagged `24-72h` via `ln(rMSSD)` e Robust Z-Score). In `DualRoleWeightingCalculator`, 0 minuti giocati produce `0/0 = NaN`; `TacticalRole` usa enum incompatibili (`athlete.ts` EN vs `api-contracts-spec.json` IT). Per il Cold-Start `< 6 mesi`, un ruolo con `< 3` giocatori in rosa (es. portieri) rende la mediana di squadra non significativa senza fallback su Silo 3; l'API non definisce come $\pm 20\%$ alteri `HIGH_FATIGUE_RISK`.
  - **Dipendenze export mancanti:** `FullExportEngine.ts` richiede `.pptx`, `.docx`, `.pdf`, `.xlsx`, `.csv`, ma `package.json` ha **solo `exceljs`** (`pptxgenjs`, `docx`, `jspdf` assenti) e `Engine 5` server-side (`POST /api/v1/club/analysis/export-dossier`) manca in `api-contracts-spec.json`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `src/logic/excel-exporter.ts` (`protected: false`), `calculatePearsonCorrelation` (`pap-stats-engine.ts:303-366`, dopo fix `n===3`), `DualTacticalRoleAssignment` (`src/types/athlete.ts`) e `RobustZScoreWindow` (`src/types/readiness.ts`).
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza da `TASK-027`, spostare fusione GPS/HRV, cold-start e export pesanti su Cloud Run (`Engine 3` & `Engine 5`), unificare `TacticalRole`, usare coupling lagged `ln(rMSSD)` vs EWMA ACWR/HSR Z-score, e definire fallback a 3 livelli (`individual >= 28d` -> `club cohort n >= 3` -> `Silo 3 benchmark +/- 20%`).

#### `TASK-029`: Cross-Module Baseline Bridge & Private Role-Based RAG (`FLOW-4C #16` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-023`, `TASK-028`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Security Theater in `RoleBasedRagGatekeeper.ts`:** Filtrare i documenti RAG in client-side significa che referti medici (`RESTRICTED_MEDICAL`) ed embedding sono gia transitati in rete o risiedono in IndexedDB. Inoltre l'attuale `src/rag/` (`vector-store.ts` `t7_rag_db`) e non cifrato, privo di `clubId` e `confidentiality_level`, non usa mai `cosineSimilarity` (`vectorScore: 0`), tronca token `<= 2` (`'sj'`, `'dj'`, `'kg'`), hardcoda `documentName` e in `useRag.ts:150-205` restituisce risposte template hardcoded.
  - **Instabilita del Baseline Bridge & Conflitti Probabilistici:** Aggiornare in tempo reale la baseline con singole sedute affaticate senza filtro MAD/IQR corrompe i riferimenti stagionali (mascherando l'overtraining). Affidare il `ConflictAlertBanner` (`99%` accuracy in `16-...md:109`) alla sola ricerca semantica RAG produce falsi negativi clinici: servono `club_conflict_rules` strutturate validate dal medico (Human-in-the-Loop) + valutazione deterministica `POST /clinical/triage-impact`.
  - **Ingestion PDF/Excel/Note Vocali impossibile client-side:** `package.json` non ha `pdfjs-dist`, `mammoth` ne ASR Whisper WASM (`document-parser.ts:108` chiama `file.text()` sui `.pdf` leggendo byte corrotti!). Su iOS Safari `MediaRecorder` registra `audio/mp4` AAC (non `audio/webm` Opus). `16-...md:118` va chiarito come enclave privata T7 server-side, e tutti gli endpoint `/api/v1/club/rag/*` / `universal-upload` mancano in `api-contracts-spec.json`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Coordinare `ConflictAlertBanner` e UI citazioni con `src/features/rag/StructuredAnswerCard.tsx` (`TASK-032`), `SyncQueueService` (`TASK-003`), `useAthleteContext()`, `useTier()` e `ViewStateContainer`.
- **Correzione Specifica Richiesta:**
  1. Dismettere `src/rag/vector-store.ts` per tutti i flussi Tier 3 clinici, trasformare `RoleBasedRagGatekeeper.ts` in puro client API verso Silo 2 KMS con PostgreSQL `FORCE ROW LEVEL SECURITY` (`RLS-Before-LLM`), estrarre `club_conflict_rules` deterministiche lato server con citazione fonte anonimizzata per non-medici (`Art. 348 c.p.`), e separare aggiornamenti baseline stagionali da readiness acuta.

---

### Macro-Sezione 8: Libreria Fonti Scientifiche & AI Studio (Colonna 5 / Flow 5A, 5B, 5C) — `TASK-030`..`TASK-032`

#### `TASK-030`: Open Access Scientific Archive (`FLOW-5A #05` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-009`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dataset `src/data/sources.ts` incompatibile con i filtri richiesti:** Su `322` paper verificati esistono **`0` campi `doi`**, `321` URL PubMed (`1` mancante), **`0` flag Open Access vs Premium** (impossibile distinguere OA da studi a pagamento in Tier 1!), **`0` campi `muscleTarget`** (distretto muscolare), e solo **`78/322`** record con `rules.injuries`.
  - **Drift Tipi & Gating Navigazione:** `src/types/sources.ts` (`ScientificPaper`, con `doi?`) e inutilizzato; `SourcesView.tsx` usa `ScientificSource` (`src/types/rag.ts`, privo di `doi`). Inoltre `navigation-config.tsx:104-109` mappa `'Fonti Scientifiche & AI Studio'` sotto `id: 'community'` con **`requiredTier: 'tier2'`**, bloccando di fatto Tier 1!
  - **Conflitto PDF Viewer vs Link Esterno:** `05-...md:39,93-95` richiede `PdfReadOnlyViewer` (`react-pdf`) con stream effimero TTL 120s senza selezione testo/download, mentre `PaperDetailModal.tsx:178-203` espone un `<a href={paper.url} target="_blank">` esterno; inoltre `package.json` non ha `react-pdf` / `pdfjs-dist` e su iOS Safari la soppressione del click destro non impedisce Share/Screenshot.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/features/sources/SourcesView.tsx` (399 righe), `PaperDetailModal.tsx` (229 righe) e `src/logic/scientific-sources-matcher.ts` esistono gia: creare `OpenAccessCatalogView.tsx` da zero violerebbe Regola 02.
- **Correzione Specifica Richiesta:**
  1. Arricchire `src/data/sources.ts` con `doi`, `isOpenAccess`, `muscleTargets`, `trainingCategory`, unificare `ScientificPaper`/`ScientificSource`, aggiornare `SourcesView.tsx` con `ViewStateContainer` + lock OA Tier 1 anziche creare `OpenAccessCatalogView.tsx`, e correggere `navigation-config.tsx` per esporre `sources` a Tier 1.

#### `TASK-031`: Premium Synthesis, Commissione & In-App Offline Study Area (`FLOW-5B #11` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-003`, `TASK-030`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dataset Schede Sintesi assente:** `src/data/sources.ts` ha **0** `PremiumSynthesisCard` strutturate (`study_objective`, `sample_and_methodology`, `key_findings`, `practical_takeaways`).
  - **Librerie assenti & Limiti iOS Safari su `StudyAreaDigitalDesk.tsx`:** La task richiede evidenziatore, matita, gomma, mappe concettuali ed **evidenziazione PDF** (fino a `25 MB`), ma `package.json` ha **0** librerie PDF (`pdfjs-dist`, `react-pdf`) e **0** librerie canvas/diagrammi (`konva`, `fabric`, `tldraw`). Su iOS Safari PWA, renderizzare PDF multi-pagina ad alta DPI su `<canvas>` esaurisce il cap RAM (~384 MB), il disegno touch confligge con lo scroll (`touch-action`), e blob da 25 MB in IndexedDB rischiano eviction dopo 7 giorni.
  - **Conflitto IDB & API Crossref:** `11-...md:102` crea un secondo DB `T7_StudyArea_DB`, mentre `TASK-031:549` usa `study_notes` in `IndexedDBService` (`t7_workout_offline_db`). Chiamare `api.crossref.org` dal client (`11-...md:107`) perde i vantaggi offline e viola l'isolamento richieste. Manca routing verso `TASK-043` e mancano tabelle Prisma (`premium_study_summaries`, `community_research_submissions`) ed endpoint `/api/v1/pro/sources/*`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `src/services/storage/types.ts:67-81` definisce gia `StudyNoteRecord` (con `canvasData?: string`, `sourceId`, `tags`, `siloPartition`, `clubId`) su `STORE_STUDY_NOTES`. Usare `SyncQueue` per invii offline alla Commissione T7.
- **Correzione Specifica Richiesta:**
  1. Unificare la persistenza su `IndexedDBService` (`STORE_STUDY_NOTES`), aggiungere `pdfjs-dist` (con rendering lazy singola pagina + limite DPI) e libreria canvas leggera (o SVG vettoriale per mappe concettuali), instradare lookup Crossref via backend/SyncQueue, popolare schede sintesi in `src/data/`, e collegare la task a `TASK-043`.

#### `TASK-032`: Academic Quality Indicators, Bollettino & 1-Click RAG Sync (`FLOW-5C #17` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-029`, `TASK-031`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza sovra-bloccante da `TASK-029`:** Paralizza la Colonna 5 Tier 3 dietro l'intera pipeline Video/VBT/GPS/Readiness (`029` <- `023/028` <- `027/025`).
  - **Dati CEBM & Quartili ISI JCR mancanti/proprietari:** `src/data/sources.ts` espone solo `studyType` (`Linee Guida`, `Meta-analisi`, `RCT`, `Revisione Sistematica`), nessun livello Oxford CEBM I-V ne quartile ISI JCR Q1-Q4 (Clarivate JCR e un dataset proprietario su licenza non presente e non inventabile client-side).
  - **Rischio violazione `ADR-01` & Mismatch `pgvector`:** Collegare `StudyChatbotPanel` o `OneClickRagSyncButton` a `src/rag/` locale violerebbe `ADR-01` e `17-...md`. Inoltre `17-...md:111-112` usa **`vector(1536)`** (`t7-biomedical-embed-1536`) in conflitto con **`VECTOR(768)`** (`gemini-embedding-2`) di `18-...md:139-148`.
  - Mancano tabelle Silo 2 (`team_scientific_rag`, `weekly_scientific_bulletins`, `team_study_folders`), pipeline cron RSS/API server-side per il bollettino settimanale, contratti `@google/genai` in OpenAPI e dipendenza in `TASK-043`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `StructuredAnswerCard.tsx`, `RAGSearchResult` (`src/types/rag.ts`) e `SyncQueue` per le richieste di `OneClickRagSyncButton` (etichettando `siloPartition: 'silo2_club_bunker'` + `clubId`).
- **Correzione Specifica Richiesta:**
  1. Rimuovere la dipendenza bloccante da `TASK-029` introducendo un `RagIngestionService` condiviso (`004, 010C, 031`), standardizzare dimensione embedding Silo 2 (`768` vs `1536`), mappare deterministicamente CEBM dai metadati certificati server-side (e rimuovere/licenziare JCR), e aggiungere tabelle Prisma + OpenAPI `/api/v1/club/sources/*`.

---

### Macro-Sezione 9: Preferiti Multi-Tier (Colonna 6 / Flow 6A, 6B, 6C) — `TASK-033`..`TASK-035`

#### `TASK-033`: Linear Relational Bookmarks (`FLOW-6A #06` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-017`, `TASK-020`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Violazioni Tier 1 & Scope in `useFavorites.ts` e `FavoritesView.tsx` esistenti:** `src/hooks/useFavorites.ts:12,39,57-59` legge/espone `customExercises` (`t7_custom_exercises`), vietato in Tier 1 (`TASK-033:588`). `FavoritesView.tsx:34-37` filtra solo `getAllExercises()` omettendo completamente le **schede pre-confezionate (`#03`)**.
  - **Storage non isolato & Bug UI:** `useFavorites.ts` usa `window.localStorage` globale (`t7_favorites`) senza `userId` o `siloPartition` (leak tra account su device condiviso) invece di `IndexedDBService`. In UI (`08-live-ui-ux-browser-audit.md:26`), `1` preferito stampa `"1 esercizi salvati"`, e `App.tsx:277-281` non usa `formatBadgeCount()` (`99+`).
  - Mancano tabella `user_favorites` in `schema-prisma-silo1-social.prisma` e route `/api/v1/favorites` in `api-contracts-spec.json`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Evitare di duplicare `src/features/favorites/FavoritesView.tsx`, `useFavorites.ts` e `src/services/storage/types.ts` (dove `STORE_FAVORITES_CACHE` e `FavoritesCacheRecord` esistono gia inutilizzati!).
- **Correzione Specifica Richiesta:**
  1. Rifattorizzare `useFavorites.ts` su `IndexedDBService` (`STORE_FAVORITES_CACHE`) + `SyncQueue` con chiave `userId` e migrazione one-shot da `localStorage`, estendere `FavoritesView.tsx` alle schede base `#03`, nascondere `customExercises` in Tier 1, e correggere plurale + `formatBadgeCount`.

#### `TASK-034`: Thematic Folders, Custom Tags & Template Bookmarks (`FLOW-6B #12` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-018`, `TASK-021`, `TASK-031`, `TASK-033`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Contraddizione Silo nel Registry:** `MASTER-FLOWCHART-REGISTRY.md:66` colloca `pro_favorites` su **Silo 2**, mentre `TASK-034:603,611`, `12-...md:54-58` e `Registry:246` impongono **`Silo 1 Pro`** (unico conforme a Regola 08).
  - **Puntatori rotti cross-device & Tipi mancanti:** I puntatori `LOCAL_STUDY_NOTE_REF` verso note locali IndexedDB (`#11`) risultano rotti su un secondo dispositivo se non si implementa il fallback alla scheda sintesi cloud descritto in `12-...md:134` (omesso in `TASK-034`). Inoltre `FavoriteItemType` (`src/services/storage/types.ts:87`) non include `'program_template'` ne `'local_study_note'`, e `TASK-034` non vincola le cartelle a singolo livello (multi-livello `ltree` e solo Tier 3).
  - **Schema/API/Routing assenti:** Mancano `pro_favorite_*` in `schema-prisma-silo1-social.prisma`, `/api/v1/pro/favorites/*` (incluso `/templates/{id}/clone`) in OpenAPI, e `TASK-034` e assente da `TASK-043`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `FavoritesCacheRecord` (`src/services/storage/types.ts:96-97`) include gia `folderId?: string` e `tags: readonly string[]`, e `indexeddb.ts:150` crea gia `INDEX_FAVORITES_FOLDER_ID`. Riusare `FavoritesView.tsx` componendolo per Tier.
- **Correzione Specifica Richiesta:**
  1. Correggere `MASTER-FLOWCHART-REGISTRY.md:66` a `Silo 1 Pro`, estendere `FavoriteItemType` in `storage/types.ts`, applicare deny-list esplicita su puntatori `DATA_ANALYSIS_*` sia in UI sia al gateway, implementare fallback cloud per note studio su altro device, e aggiungere modelli Prisma + OpenAPI.

#### `TASK-035`: Enterprise All-in-One Favorites, Team Pinning & Medical Secret RLS (`FLOW-6C #18` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-019`, `TASK-022`, `TASK-029`, `TASK-032`, `TASK-034`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Vulnerabilita fatale GDPR Art. 9 (`MedicalSecretRlsFilter.ts` client-side):** Filtrare silenziosamente nel client TS i referti medici del team (`TASK-035:627,630`) significa che record e metadati clinici arrivano nella risposta HTTP / stato React / IndexedDB del browser di qualsiasi coach, aggirabili via DevTools o modificando `t7_simulated_role` in `localStorage` (`TierContext.tsx:43`), in violazione diretta di `18-...md:156-311` (`PostgreSQL FORCE ROW LEVEL SECURITY` + `RLS-Before-LLM`).
  - **Confusione Client vs DB Engine:** `ltree` (GiST), `tsvector` (GIN) e `pgvector` (HNSW) sono primitive PostgreSQL server-side su Silo 2, non eseguibili in componenti React/TS.
  - **Esclusione Nutrizionista nelle policy RLS:** `18-...md:178,191,210,227,241` limita `CLINICAL_GDPR_ART9` a `R4_TEAM_DOCTOR` e `R3_TEAM_PHYSIO` e `ClubStaffRole` in Prisma Silo 2 non ha `NUTRITIONIST`/`DIETITIAN`, bloccando silenziosamente `clinical_nutritionist` e `dietitian` (`src/types/tier.ts:71-77`).
  - Mancano `club_favorite_trees`, `club_favorite_items`, `club_favorite_embeddings` in `schema-prisma-silo2-bunkers.prisma`, gli endpoint in `api-contracts-spec.json`, e `TASK-035` e orfana in `TASK-043`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `isClinicalStaff()`, `SENSITIVITY_CLINICAL`, `SILO2_CLUB_BUNKER` (`src/types/tier.ts`), `FavoritesCacheRecord` (`clubId`, `siloPartition`) e `ViewStateContainer`.
- **Correzione Specifica Richiesta:**
  1. Eliminare il filtro di sicurezza client-side (`MedicalSecretRlsFilter.ts` solo eventuale helper UI/cache-purge), imporre segregazione esclusiva via PostgreSQL `FORCE ROW LEVEL SECURITY` + Envoy RBAC su Silo 2 senza mai salvare record `CLINICAL_GDPR_ART9` in `favorites_cache` condiviso, allineare `ClubStaffRole` e policy RLS includendo nutrizionisti/dietisti, e aggiungere tabelle Prisma + OpenAPI.

---

### Macro-Sezione 10: Diario Nutrizione e Stile di Vita (Colonna 7 / Flow NUT-1A, 2B, 3C) — `TASK-036`..`TASK-038`

#### `TASK-036`: Consumer Body Metrics & Educational Nutritional Guides (`FLOW-NUT-1A #23` - Tier 1) (`[ ]` in Roadmap | Dipendenze: `TASK-001`, `TASK-009`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Formula Sweat Rate incompleta & edge cases non guardati:** `TASK-036:642` semplifica il reintegro in `1.5 x peso perso`, mentre `23-...md:50-52,122-124` definisce `(Peso Pre - Peso Post + Liquidi Assunti - Perdite Urinarie) / Durata (h)`, `% Dehydration` (alert $\ge 2\%$) e target `1.2..1.5 x perdita netta`. Mancano guardie per `durationMinutes <= 0` (divisione per zero), `weightPostKg > weightPreKg` (iperidratazione -> valore negativo), `urineLossL > totalLoss` e `weightPreKg <= 0`.
  - **Input mancanti per BMR (`Mifflin-St Jeor` / `Harris-Benedict`):** Entrambe le equazioni richiedono **`sex`** (`male` | `female`) e **`ageYears`**, assenti in `BodyMetricsEntry` (`src/types/nutrition.ts:162-180`) e in `Athlete` (`src/types/athlete.ts:71-89`, dove `dateOfBirth` e opzionale).
  - **Conflitti di schema/routing/export:** `DietaryPattern` (`src/types/nutrition.ts:48-52`) include `'pescatarian'` non ammesso dal `CHECK` SQL (`23-...md:263`); manca il file target per l'export PDF statico (`jspdf` assente); manca la rotta `'nutrition'` in `src/App.tsx`; mancano dati seed in `src/data/` per guide alimentari e prontuario AIS A-D, nonche tabelle Prisma Silo 1 ed endpoint OpenAPI. `23-...md:49-55` colloca i calcolatori in Corsia 3 server, mentre `TASK-036` li mette nel client (accettabile per formule pubbliche offline, purche isolate da AI/wearable/programmazione).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `BodyMetricsEntry`, `DietaryPattern`, `REHYDRATION_RATIO_MIN = 1.2`, `REHYDRATION_RATIO_MAX = 1.5` (`src/types/nutrition.ts`), `EPSILON_DIVISION_GUARD` (`metrology-guard.ts`), `Chart.js` (`^4.4.2`, rimuovendo il vecchio `@types/chart.js: ^2.9.41`), e `UnifiedExporter` (`jspdf`).
- **Correzione Specifica Richiesta:**
  1. Aggiungere `sex` e `ageYears` a `BodyMetricsEntry`/calculator DTO, implementare la formula completa Murray & Armstrong con guardie matematiche, allineare `DietaryPattern`, creare i dataset statici AIS A-D e guide in `src/data/`, aggiungere target `PdfExport` (via `jspdf`), e aggiungere modelli Prisma + OpenAPI `/api/v1/nutrition/*`.

#### `TASK-037`: Pro Clinical vs Coach Nutrition & Body Composition BIA (`FLOW-NUT-2B #24` - Tier 2) (`[ ]` in Roadmap | Dipendenze: `TASK-012`, `TASK-036`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Bypass legale Art. 348 c.p. / Legge 3/2018 in `LegalRoleGatekeeper.tsx`:** Con `TierContext.DEFAULT_SIMULATOR_ENABLED = true` e `t7_simulated_role` / `t7_simulated_clinical_license` modificabili in `localStorage` (`TierContext.tsx:36-43,469,505,523`), qualunque coach o PT non sanitario puo auto-abilitarsi a `'clinical_nutritionist'` e sbloccare le diete cliniche grammate. Inoltre `schema-prisma-silo1-social.prisma:17-23` conosce solo `NUTRITIONIST` (senza `DIETITIAN`, `DOCTOR`, `registryType` o `alboNumber`).
  - **BIVA R-Xc & Plicometria JP7 incomplete:** Mancano i **parametri bivariati di riferimento Piccoli et al.** ($\mu_{R/H}, \sigma_{R/H}, \mu_{Xc/H}, \sigma_{Xc/H}, r$ per sesso e popolazione atletica vs generale) per calcolare la distanza di Mahalanobis $D^2$ e le ellissi 50%/75%/95%. Mancano `sex` su `JacksonPollock7` (`src/types/nutrition.ts:80-89`), guardie `heightCm <= 0`, `resistanceOhms` fuori range `[200, 1200] Ohm` (`24-...md:342`), uso di `Math.atan2(xc, r)` per angolo di fase, e clamp `%FM` in Siri (`[2%, 70%]`).
  - **Contraddizione Curfew Caffeina:** `TASK-037:665,673` e `src/types/nutrition.ts:19` (`CAFFEINE_CURFEW_HOUR_24H = 16`) bloccano la caffeina dopo le **16:00** (booleano), mentre `24-...md:60` blocca **`> 200 mg dopo le ore 17:00`**.
  - **File target & dipendenze mancanti:** `24-...md` richiede export `.docx`, import calorico wearable T7-only e AI Rationale 70% con link Colonna 5, ma `TASK-037` non lista alcun componente/servizio per questi e `package.json` manca di `docx`. Mancano tabelle Prisma Silo 1 Pro ed endpoint OpenAPI.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Riusare `canPrescribeNutrition()`, `NUTRITION_PRESCRIPTION_ROLES` (`src/types/tier.ts`), `canPrescribeDiet` (`TierContext`), `SkinfoldAssessment`, `BiaVectorMetrics`, `MealPlan` (`src/types/nutrition.ts`), `useBle()` (solo T7) e `src/logic/excel-exporter.ts` (`protected: false`).
- **Correzione Specifica Richiesta:**
  1. Rendere `LegalRoleGatekeeper.tsx` puramente presentazionale guidato da JWT server (`simulatorEnabled = false` in prod) con stripping server-side di `gram_weights` da Envoy per non clinici, integrare i coefficienti Piccoli BIVA e `sex` in `JacksonPollock7`, risolvere il conflitto caffeina (`16:00` vs `17:00 / >200 mg`), aggiungere `docx` (o `Engine 5`) e tabelle Prisma + OpenAPI `/api/v1/nutrition/pro/*`.

#### `TASK-038`: Dynamic Team Periodization, EA/REDs & Doping Batch Verification (`FLOW-NUT-3C #25` - Tier 3) (`[ ]` in Roadmap | Dipendenze: `TASK-013`, `TASK-022`, `TASK-037`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **API Antidoping inesistente & CORS (`DopingBatchVerifier.ts`):** `25-...md:141` punta a `https://api.wetestyoutrust.com/v1/batches/{batch_id}`, ma ne Informed Sport ne Cologne List offrono una REST API pubblica CORS-enabled chiamabile dal browser. In assenza di risposta certa, la dispensazione va bloccata in stato `PENDING_VERIFICATION` (`25-...md:324`).
  - **Edge cases matematici & fisiologici in `DynamicEnergyAvailabilityEngine.ts`:** Con `FFM <= 0`, `NaN` o assenza di scansione DEXA/BIA iniziale (`25-...md:179`), $(EI - EEE)/FFM$ produce `Infinity`/`NaN` (serve stato `INSUFFICIENT_BODY_COMP_BASELINE`, non numero). Se `EEE > EI`, `EA < 0` e reale e va segnalato come deficit estremo (`high_risk_reds`), mai silenziosamente azzerato; `EI < 0` o `EEE < 0` vanno rifiutati. Inoltre `TASK-038` e `EnergyAvailabilityRecord` (`nutrition.ts:152-160`) usano un solo giorno con `EEE` grezzo, invece di sottrarre il dispendio basale durante l'allenamento e calcolare la **media mobile su 3 e 7 giorni** (`25-...md:57,130`).
  - **Violazione `ADR-01` & GDPR Art. 9:** `NutritionalRagChatbot.tsx` non deve usare `src/rag/` locale ma il bunker Silo 2 KMS (`RLS-Before-LLM`); `RedFlagsHumanInTheLoopModal.tsx` richiede sblocco server-side autenticato del `CLUB_DOCTOR` / `SPORTS_DOCTOR` e mascheramento di trigger clinici (`amenorrhea_flag`, biomarcatori ematici) verso i coach.
  - **Dipendenze mancanti & omissioni:** `TASK-038` omette **`TASK-028`** (GPS/HRV per `MdxNutritionSync`) e **`TASK-029`** (RAG & baseline bridge), non ha file target per l'ingestion DEXA PDF/XLSX (GE Lunar/Hologic, con `pdfjs-dist` assente) ne per i biomarcatori ematici (`25-...md`), e mancano tutte le 5 tabelle Prisma Silo 2 + OpenAPI `/api/v1/nutrition/elite/*`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - **Costante duplicata:** `TASK-038:694` ridefinisce `EA_RED_FLAG_THRESHOLD = 30.0`, ma `src/types/nutrition.ts:11` esporta gia `LEA_THRESHOLD_KCAL_KG_FFM = 30.0` (e `OPTIMAL_EA_THRESHOLD_KCAL_KG_FFM = 45.0`). Riusare `isClinicalStaff`, `SILO2_CLUB_BUNKER` e `EPSILON_DIVISION_GUARD`.
- **Correzione Specifica Richiesta:**
  1. Sostituire la chiamata client `wetestyoutrust.com` con proxy server-side Corsia 3 + `antidoping_batch_registry` Silo 2 + fallback `PENDING_VERIFICATION`, aggiungere dipendenze `TASK-028` e `TASK-029`, implementare EA rolling 3d/7d con sottrazione EEE basale e guardia `FFM >= 20 kg`, collegare `NutritionalRagChatbot` al server Silo 2, riusare `LEA_THRESHOLD_KCAL_KG_FFM`, e aggiungere Prisma/OpenAPI.

---

### Macro-Sezione 11: Profilo Personale, Hub Dispositivi, Monetizzazione & Bridges (Layer 8) — `TASK-039`..`TASK-042`

#### `TASK-039`: Profilo Personale Utente, Dossier Salute & App Switcher 3-in-1 Bridge (`[ ]` in Roadmap | Dipendenze: `TASK-010`, `TASK-011`, `TASK-014`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa `TASK-039 -> TASK-014`:** Il Profilo Personale Utente (usato da Tier 1 Consumer e lavoratori Movely) non deve essere bloccato dal Roster EMR di squadra (`014 -> 013 -> 012 -> 011`).
  - **Perimetro dati & Barriera Sanitaria Movely (`FLOW-M1`):** `HealthDossierSection.tsx` mescola dati Silo 1 consumer, bridge SSO Movely e referti terapeutici senza distinguere `Silo 1` vs `Silo 2`, e senza un `AuthContext` reale la *"cifratura at-rest e accessibili solo con credenziali personali"* (`riga 716`) e inattuabile. Il bridge SSO da Movely deve restare rigorosamente unidirezionale verso T7 senza esporre mai dati Art. 9 al tenant HR Movely (`19-...md:10,52,406`).
  - **Ambiguita App Switcher & Bug `src/types/tier.ts`:** `AppSwitcherBridgeModal.tsx` non precisa se apra rotte interne, URL esterni (`movely.t7workout.app`, `together.t7workout.app`) o modali; manca il routing Tier-aware (`Tier 1 -> FLOW-TS1`, `Tier 2 -> FLOW-TS2`, `Tier 3 -> FLOW-TS3` con mTLS/Ghost Mode e zero leak Silo 2); `src/types/tier.ts:110-123` limita `companion_movely` a Tier 3 ed esclude `companion_together` da Tier 1. Mancano endpoint `/profile`, `/health-dossier`, `/sso/bridge-token` in `api-contracts-spec.json` e limiti MIME/size per upload referti.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `PersonalWorkoutHistory.tsx` duplica `CertifiedT7CardsHistory` (`TASK-010`, `src/features/home/`); `GlobalHeader.tsx:165-210` espone gia `onProfileClick` (oggi no-op in `App.tsx`).
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza `TASK-014` (dipendere da `004, 009, 010, 010B` + opzionale `011`), cablare `onProfileClick` in `GlobalHeader`, riusare `CertifiedT7CardsHistory`, correggere `companion_movely`/`companion_together` in `src/types/tier.ts`, specificare routing SSO 3-in-1 per Tier e censire `/profile` + `/health-dossier` in `api-contracts-spec.json`.

#### `TASK-040`: Device Manager Hub & Hardware Telemetry Matrix (`[ ]` in Roadmap | Dipendenze: `TASK-006`, `TASK-025`, `TASK-028`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenze spurie (`TASK-025`, `TASK-028`):** L'hub BLE consuma `BleContext` (`TASK-006`), `TierContext` (`TASK-004`) e `ViewStateContainer` (`TASK-009`), non la Live Camera WebRTC (`025`) ne la fusione GPS/HRV (`028`).
  - **Incompatibilita iOS Safari PWA & Sensori non-BLE:** `navigator.bluetooth` **non esiste su iOS/iPadOS Safari e PWA iOS**. Inoltre Garmin (ANT+/Connect API), Catapult e pedane di forza Kistler/Hawkin (USB/SDK/LAN/Cloud) citati a riga 726 **non sono collegabili via Web Bluetooth GATT nel browser**.
  - **Metriche diagnostiche non esposte dal browser & Spoofing:** Web Bluetooth GATT non espone pacchetti persi o sequence number di link-layer BLE (richiede contatore di sequenza applicativo nel payload proprietario T7); non esiste un "vendor ID" uniforme nei filtri `requestDevice` (solo `services`, `namePrefix` o `manufacturerData`); il gating BLE lato client in `BleContext.tsx:46` (`DEFAULT_ALLOWED_TIER = 'tier3'`) e aggirabile senza validazione JWT server-side.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Consumare direttamente `useBle()` (`src/context/BleContext.tsx`, 1316 righe) e coordinarsi con `BleStatusPill.tsx` evitando di riscrivere logica di scan/filtri GATT.
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenze `TASK-025` e `TASK-028` (dipendere da `004, 006, 009`), separare nella UI *Sensori Web Bluetooth (Chrome/Edge/Android)* da *Import File/Cloud API (Garmin/Catapult/Kistler)*, aggiungere banner iOS Safari con guida fallback (Capacitor bridge / CSV / inserimento manuale), e collegare la validazione hardware ai claim Tier del JWT.

#### `TASK-041`: Pannello Abbonamenti, Token AI Manager, Store T7 & Pubblicita Tier-Gated (`[ ]` in Roadmap | Dipendenze: `TASK-004`, `TASK-039`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Dipendenza falsa da `TASK-039`:** Billing, metering token AI e banner Tier-gated dipendono da `TierContext` (`004`) e `TierUpgradeModal` (`008`), non dal Dossier Salute (`039`).
  - **Bypass Ad-Gating & Token Metering client-side:** Poiche `TierContext` usa `localStorage` (`simulatorEnabled = true`), qualunque utente puo impostare `tier3` per azzerare le pubblicita o bypassare i limiti Token AI (`BudgetConfig` e verifica piano devono vivere sul server).
  - **Conflitto Etico, GDPR Art. 9 & App Store Rules:** Montare banner pubblicitari (`TierGatedAdBanner`) in viste contenenti dati sanitari (`TASK-011` PAR-Q+, `TASK-021` Triage 119, `TASK-036/037` Nutrizione, `TASK-039` Dossier Salute) confligge con GDPR Art. 9 e con il posizionamento T7 (`19-...md:274`, `20-...md:17,298`). Inoltre vendere token/upgrade digitali in un eventuale wrapper iOS senza IAP viola le policy App Store.
  - **Specifiche incomplete & responsabilita eterogenee:** Accorpa billing SaaS, metering AI, gamification Cavia (`FLOW-TS1`), e-commerce hardware e ads in un solo modulo; manca il file target per *Portafoglio Token Premio* e la definizione di metrica/soglie "Token AI 70%"; `api-contracts-spec.json` non ha endpoint per Stripe Billing, token ricarica o e-commerce Store T7.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Agganciarsi a `TierUpgradeModal.tsx` (`TASK-008`, `onRequestUpgrade`) e collegare il Portafoglio Token Premio al ledger Cavia di `FLOW-TS1` (`20-...md`).
- **Correzione Specifica Richiesta:**
  1. Rimuovere dipendenza `TASK-039` (dipendere da `004, 008, 009, 010B`), vietare il rendering di `TierGatedAdBanner` su viste cliniche/anamnestiche oltre che su Tier 3, spostare metering AI e piani su backend/Stripe Checkout esterno su web, definire file target e tassi del Portafoglio Token Premio, e aggiungere contratti OpenAPI billing.

#### `TASK-042`: Persistent Floating FAB Chatbot AI 24/7 (Tier 3 ONLY) (`[ ]` in Roadmap | Dipendenze: `TASK-022`, `TASK-029`, `TASK-038`)
- **Stato Reale:** `[ARANCIONE]`
- **Severita:** `[ALTO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Proliferazione di 4 interfacce Chatbot:** Coesistono `StudyChatbotPanel` (`TASK-032`), `NutritionalRagChatbot` (`TASK-038`), `src/features/rag/RagView.tsx` e questo FAB globale (`TASK-042`), senza un layer conversazionale unificato.
  - **Dipendenze incomplete & Contraddizione visibilita:** Mancano `TASK-004` (`useTier`) e `TASK-005` (`useAthleteContext` richiesto esplicitamente a riga 762). Inoltre riga 760 limita il FAB a 4 sezioni (*Catalogo, Programmazione, Fonti, Nutrizione*), contraddicendo il titolo *"24/7"* e `TASK-043:794` (*"Integrazione persistente"*).
  - **Collisione UI garantita con `.bottom-nav` mobile & Scala `z-index`:** `.bottom-nav` (`App.tsx:304`, `BottomNav.tsx`) occupa `60px + env(safe-area-inset-bottom)` in basso con il tasto **"Altro"** proprio in basso a destra (`z-index: 40` / `200`, mentre `css/style.css` usa `9999`, `99999`, `999999` senza scala condivisa). Un FAB in basso a destra senza offset dinamico copre la bottom-nav su mobile `390px`. Mancano focus trap, `role="dialog"`, `aria-modal="true"`, `Escape` e gestione tastiera virtuale iOS (`100dvh`).
  - **Data Leakage via Context Injection:** Iniettare il contesto dell'atleta selezionato nel prompt lato client espone a prompt injection e fuga di dati clinici (`EA < 30`, referti EMR) verso i coach; il contesto va assemblato server-side con `RLS-Before-LLM` (e manca lo schema SSE/WebSocket in `api-contracts-spec.json`).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Estrarre l'hook focus-trap + `Escape` + body-scroll-lock da `TierUpgradeModal.tsx:68-119` e `useDismissiblePopover.ts`, e unificare il client chat SSE condiviso con `TASK-032` e `TASK-038`.
- **Correzione Specifica Richiesta:**
  1. Aggiungere `TASK-004` e `TASK-005` alle dipendenze, spostare l'assemblaggio contesto atleta interamente server-side (`RLS-Before-LLM`), posizionare il FAB sopra `.bottom-nav` su mobile (`bottom: calc(60px + env(safe-area-inset-bottom, 0px) + 16px)`) con scala `z-index` centralizzata, applicare focus trap accessibile, e definire l'endpoint streaming in `api-contracts-spec.json`.

---

### Macro-Sezione 12: Integration, Service Worker PWA & System Certification (Layer 9) — `TASK-043`..`TASK-045`

#### `TASK-043`: Global App Integration & Lazy Routing (`[ ]` in Roadmap | Dipendenze: `008, 010, 014, 016, 017, 020, 024, 030, 033, 036, 039, 040, 041, 042`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Anti-pattern "Big-Bang Integration" (33 moduli scollegati):** Rinviare tutto il cablaggio a `TASK-043` ha gia prodotto la spaccatura osservata oggi in `src/App.tsx`: `showNavigation={false}` (disabilita `SidebarNav`, `BottomNav`, `TierUpgradeModal`), `ControlRoomView` orfana, `ViewStateContainer` orfano, 6 tab custom prive di gating RBAC/Tier, `50/154` file orfani, e `0` viste attive che usano `useTier`/`useAthleteContext`/`useBle`/`indexedDBService`.
  - **7 Task escluse dal grafo di `TASK-043`:** `TASK-015` (Inbox/Chat), `TASK-018`, `TASK-019`, `TASK-031`, `TASK-032`, `TASK-034`, `TASK-035` non rientrano nella chiusura transitiva di `TASK-043`.
  - **Bypass RBAC via Deep-Link Hash & Mismatch Moduli:** `resolveTabFromHash` senza guardie `isModuleAllowed()` permette l'accesso diretto a `#rag`, `#roster`, `#analisi` via URL. `AppModuleId` (`src/types/tier.ts`) manca di `#roster`, `#calendario`, `#profilo`, `#dispositivi`, `#abbonamenti`, `#comunicazioni`; `navigation-config.tsx` prevede max 5 tab + "Altro" su `BottomNav` (7 voci totali) contro 10+ sezioni in `TASK-043:782-792`; manca chiarezza su `#rag` e sugli shortcut `manifest.json` (`#wizard`, `#catalog`).
  - **Bundle Monolitico & Regressioni CSS/A11y:** Il build corrente emette un singolo chunk JS da `2.59 MB` (`dist/assets/index-Bdll11ga.js`) privo di `React.lazy`, `<Suspense>` e `manualChunks` in `vite.config.ts` (per `exceljs`, `chart.js`, `three`). Inoltre `6 modali su 6` montate mancano di focus trap (`5` con `role="dialog"` + `Edit Exercise Modal` in `ExerciseContextMenu.tsx` priva anche di `role="dialog"` / `Escape`), `.vbt-dashboard-grid` e `.rag-dashboard-grid` mancano nel CSS su mobile `390px`, `<main>` e annidato dentro `<main>` in `AnalysisView` e `RagView`, e 10 file hanno `33..142` stili inline `style={{`.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `GlobalNavigationShell.tsx` gestisce gia `activeModule`, `onModuleChange`, `SidebarNav`, `BottomNav` e `TierUpgradeModal`.
- **Correzione Specifica Richiesta:**
  1. Abolire l'attesa Big-Bang: abilitare **subito** `showNavigation={true}`, `ControlRoomView` su `#home` e gating `isModuleAllowed()` su hash e tab; estendere `AppModuleId` e `CANONICAL_MODULES`; introdurre `React.lazy` + `manualChunks` in `vite.config.ts` incrementalmente al completamento di ogni colonna; aggiungere le 7 task mancanti; riparare focus trap, touch target `>= 44x44px`, `<main>` annidati e griglie responsive.

#### `TASK-044`: Service Worker Cache Lifecycle & Offline PWA Assets (`[ ]` in Roadmap | Dipendenze: `TASK-043`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **PWA rotta in produzione (`root` vs `public/` vs `dist/`):** `sw.js` in root e `t7-workout-v127`, mentre `public/sw.js` (copiato in `dist/sw.js`) e fermo a `t7-workout-v121`. `css/style.css` in root ha `5563` righe (`137.051 B`), mentre `public/css/style.css` ne ha `5473` (`134.324 B`, priva di `2.727 B` per `.t7-bottom-nav`!). `test_check.py:188-200` controlla solo la root ignorando `public/`.
  - **`CORE_ASSETS` cieco su bundle Vite & `vite-plugin-pwa` inutilizzato:** `sw.js` pre-cacha `./css/style.css` (obsoleto!) e `./index.html`, ma **non** `/assets/index-*.js` ne `/assets/index-*.css` ne i futuri chunk `React.lazy` generati da `vite build` (`vite-plugin-pwa: ^0.20.0` e in `package.json:30` ma non configurato in `vite.config.ts`). Inoltre `dist/index.html:17` sposta il manifest in `/assets/manifest-B9ZgHYzg.json`, rompendo i percorsi relativi `./index.html` e `./icons/*` dentro `manifest.json`.
  - **Icone non-PNG, Emoji in `offline.html` & Manifest rigido:** Tutti e 4 i file `icons/icon-*.png` (`310.143 B`) sono in realta una **JPEG/JFIF `1024x1024`** (`ffd8ffe0`) rinominata `.png`; `offline.html:65,73` contiene emoji (`U+1F4E1`, `U+1F504`) vietate da Regola 01 e `theme-color` mismatch (`#1e293b` vs `#080c16` vs `#0b0e14`); `manifest.json:8` forza `"orientation": "portrait-primary"` incompatibile con i viewport 16:9 di `TASK-019` e `TASK-027` su tablet.
  - **Bug di caching in `sw.js`:** `sw.js:94-98` salva risposte HTML senza verificare `if (response.ok)` (caching di errori `500`/`404`), riga `113-119` manca `.catch()` su chunk lazy offline, riga `42,61` fa `skipWaiting()` + `clients.claim()` aggressivi rischiando mismatch chunk SPA, e `TASK-044:807` chiede di precachare modelli 3D `.glb` in `CORE_ASSETS` (saturando quota e banda su iOS Safari).
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - Configurare `vite-plugin-pwa` gia presente in `package.json:30` in modalita `injectManifest` con singolo sorgente SW.
- **Correzione Specifica Richiesta:**
  1. Eliminare i duplicati divergenti tra root e `public/`, attivare `VitePWA` (`injectManifest`) per precacheare `self.__WB_MANIFEST` (`/assets/*.js`, `/assets/*.css`), usare **runtime LRU cache** (mai `CORE_ASSETS`) per mesh `.glb` 3D, servire `manifest.json` a percorso fisso con vere PNG `180/192/512` e orientamento `any`, aggiungere `if (response.ok)` + `.catch()` offline, e rimuovere le emoji da `offline.html`.

#### `TASK-045`: End-to-End Metrological & Architectural Audit (`[ ]` in Roadmap | Dipendenze: `TASK-001`..`TASK-044`)
- **Stato Reale:** `[GIALLO]`
- **Severita:** `[CRITICO]`
- **Problemi di Ragionamento, Falle & Ambiguita:**
  - **Suite `py test_check.py` attualmente FALLITA:** Lo script si interrompe allo step `[8/17]` (`tests/metrology-guard.test.ts:264`, `'2.450\u202FN'` vs `'2450\u202FN'`) bloccando gli step `[9/17]..[17/17]`.
  - **Difetti strutturali di `test_check.py` (371 righe):** (1) `check_delimiters` (righe 25-31) conta `{ } ( ) [ ]` su testo grezzo senza lexer (125/154 file hanno delimitatori in stringhe/regex come `citation-cleaner.ts:13`); (2) valida `296` esercizi ignorando `clinical-knee.ts` (`32` esercizi, `cli_01..cli_32`) invece di `328`; (3) invoca `npx tsx` mentre **`tsx` non e in `package.json`**; (4) non esegue `npm run typecheck`, `npm run typecheck:tests`, `vite build` ne ispezione del bundle `dist/`.
  - **Copertura unit test 0% sui motori core:** Dei `58` file in `tests/`, `38` sono vecchi script `.js` (14 referenziano `../js/` rimosso); le sole 9 suite `.test.ts` lasciano al **0% di copertura** `src/physics/` (`8/8`), `src/logic/` (`10/10`), `src/parser/` (`7/7`), `src/rag/` (`5/5`), `src/data/` (`16/16`) e `6/10` hook.
  - **Audit `ADR-01` & Silos non superabile / non verificabile:** Senza `TASK-010B`/`010C` e migrazione server-side di `src/physics/`, `src/logic/`, `src/rag/`, il criterio di riga 824 (*"Nessun algoritmo proprietario esposto nel bundle client"*) fallisce per costruzione; l'isolamento Silo 1/2/3 RLS/KMS non e certificabile dal solo test runner frontend; riga 832 cita un obsoleto *"14+ suite di py test_check.py"*. Manca infine qualsiasi test E2E su DOM reale (Playwright) per verificare assenza di `NaN`/`Infinity`/`undefined` a schermo.
- **Possibilita di Efficientamento & Riuso in `src/`:**
  - `package.json:26` include gia `"dependency-cruiser": "^18.6.0"` inutilizzato nelle `devDependencies`, ideale per automatizzare il check dei confini `ADR-01` (es. vietare import di `src/physics/` o `src/rag/` dai layer UI).
- **Correzione Specifica Richiesta:**
  1. Riparare `number-format.ts` / `metrology-guard.test.ts:264`, aggiungere `tsx` in `devDependencies`, sostituire `check_delimiters` naive con AST/parser TS (`tsc --noEmit` + `vite build`), aggiornare il conteggio esercizi a `328` con unicita ID globale, configurare `dependency-cruiser` + audit statico su `dist/assets/*.js` per `ADR-01`, scrivere test unitari `.test.ts` per `physics`/`logic`/`parser`/`rag` e aggiungere smoke test E2E DOM su tutte le viste.

---

### Riepilogo Quantitativo Copertura Audit (45 / 45 Task Verificate)

| Macro-Sezione | Intervallo Task | Conteggio | `[VERDE]` | `[GIALLO]` | `[ARANCIONE]` | Criticita Dominanti |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 1. Foundation & Storage | `TASK-001`..`TASK-006` | 6 | 0 | 6 | 0 | `number-format.ts` rompe `test_check.py`; `TierContext` simulator `true`; `IndexedDBService` orfano; `BleContext` name-spoof & lattato |
| 2. Navigation & 4-State UI | `TASK-007`..`TASK-009` | 3 | 0 | 3 | 0 | `showNavigation={false}` in `App.tsx`; nav live senza gating + overflow 390px; `ViewStateContainer` assente sulle 6 viste |
| 3. Home & Onboarding | `TASK-010`..`TASK-013` | 4 | 0 | 1 | 3 | `ControlRoomView` orfana; assenza `AuthContext`; catena falsa `013->012->011`; Albi/ORCID/Movely/BMR/KMS |
| 4. Roster, EMR & Inbox | `TASK-014`..`TASK-016` | 3 | 0 | 0 | 3 | Blocco Tier 2 dietro `013`; GDPR Art. 9 client vs RLS; `ImpactCalculator` inesistente; E2EE vs WORM; DnD iOS |
| 5. Catalogo & Avatar 3D | `TASK-017`..`TASK-019` | 3 | 0 | 1 | 2 | `296` vs `328`; assenza `three`/Draco/`.glb`/muxer MP4; RAG Tier 2; FEA MPa vs N; watermark canvas bypassabile; iOS 4K120 |
| 6. Programmazione & Readiness | `TASK-020`..`TASK-023` | 4 | 0 | 1 | 3 | Bug `periodization.ts:397` (`[]`); AI Tier 1; ADR-01 (`021`, `023`); `MAD=0` & `<28d`; timing PVT sub-ms; `readiness.ts` 4 vs 5 |
| 7. Data Analisi & Telemetry | `TASK-024`..`TASK-029` | 6 | 0 | 1 | 5 | ADR-01 (`026`, `028`, `029`); duplicazione `physics/` & `parser/`; lattato BLE invalido; omografia 2D; CV/iOS BLE; `docx`/`pptx` |
| 8. Fonti & AI Studio | `TASK-030`..`TASK-032` | 3 | 0 | 1 | 2 | `0` DOI / `0` OA / `0` sintesi in `sources.ts`; `pdfjs-dist`/canvas iOS; `1536` vs `768` `pgvector`; blocco `032->029` |
| 9. Preferiti Multi-Tier | `TASK-033`..`TASK-035` | 3 | 0 | 1 | 2 | `MedicalSecretRlsFilter.ts` client-side (GDPR Art. 9); `pro_favorites` Silo 1 Pro vs Silo 2; Prisma/OpenAPI assenti |
| 10. Nutrizione & Stile di Vita | `TASK-036`..`TASK-038` | 3 | 0 | 0 | 3 | Spoof `TierContext` Art. 348 c.p.; API `wetestyoutrust.com` fittizia; BIVA/JP7/EA edge cases; caffeina `16:00` vs `17:00` |
| 11. Profilo, Devices, Ads & FAB | `TASK-039`..`TASK-042` | 4 | 0 | 0 | 4 | Archi falsi `039->014`, `040->025/028`, `041->039`; iOS senza Web BLE; Ads su dati Art. 9; FAB collisione `.bottom-nav` |
| 12. Integration, SW & Audit | `TASK-043`..`TASK-045` | 3 | 0 | 3 | 0 | Big-Bang 33 task + 7 escluse; `sw.js` `v127` vs `public/sw.js` `v121`; icone JPEG `.png`; `test_check.py` rotto & 0% test motori |
| **TOTALE PIATTAFORMA** | **`TASK-001`..`TASK-045`** | **45** | **0** | **18** | **27** | **Nessuna task e pronta all'esecuzione/rilascio senza azioni correttive preliminari** |

---
## SEZIONE 5 — Piano di Azione Strategico & Operativo in 3 Fasi ("Cosa e Come Fare")

```text
FASE 0 (Bloccante)           FASE 1 (Governance & Contratti)       SEZIONE 6 (Esecuzione Wave B..E)
Stabilizzazione App Attuale -> Riconciliazione Roadmap/OpenAPI/Lib -> Sviluppo Parallelo TASK-011..045
[Azione 0.1 .. 0.5]            [Azione 1.1 .. 1.3]                    [Wave A -> B -> C -> D -> E]
```

> [!CAUTION]
> **Regola Bloccante di Esecuzione:** Ogni azione riporta file esatti, simboli, righe verificate, passi implementativi sequenziali e criteri oggettivi di verifica. Nessun modulo di `TASK-011`..`TASK-045` puo essere avviato prima del completamento certificato della **Fase 0** (build verde, `py test_check.py` 100% PASS, sicurezza clinica di base ripristinata, shell unificata e confine `ADR-01` predisposto).

---

### FASE 0 — Sprint Immediato di Stabilizzazione, Bugfix e Allineamento App Attuale (Prerequisito Bloccante prima di `TASK-011`)

Obiettivo della Fase 0 e riportare il repository a build verde, test verdi, sicurezza clinica minima garantita, shell unificata e confine `ADR-01` predisposto prima di scrivere qualsiasi nuova feature.

#### Azione 0.1 — Fix `test_check.py`, `package.json` & Metrologia SI (`[P0 - CRITICO]`)

**Problema verificato:** `py test_check.py` fallisce allo step `[8/17]` (`tests/metrology-guard.test.ts:264`) perche `Intl.NumberFormat('it-IT')` su Node `v20.18.0` inserisce il separatore delle migliaia (`'2.450\u202FN'` invece di `'2450\u202FN'`), bloccando gli step `[9/17]..[17/17]`. Inoltre `test_check.py` usa un contatore delimitatori naive (`content.count`), ignora i `32` esercizi di `src/data/exercises/clinical-knee.ts` (`328` reali vs `296`), usa `npx tsx` senza avere `tsx` in `devDependencies`, e non invoca `tsc --noEmit`.

**Procedura passo-passo:**
1. **Fix `src/utils/number-format.ts` (righe 71-76):**
   - In `createFixedItFormatter(fractionDigits: number)`, aggiungere esplicitamente `useGrouping: false` nelle opzioni passate a `new Intl.NumberFormat(LOCALE_IT, ...)`:
     ```ts
     function createFixedItFormatter(fractionDigits: number): Intl.NumberFormat {
       return new Intl.NumberFormat(LOCALE_IT, {
         useGrouping: false,
         minimumFractionDigits: fractionDigits,
         maximumFractionDigits: fractionDigits,
       });
     }
     ```
   - Aggiornare il commento a riga 178 chiarendo che `useGrouping: false` garantisce l'assenza deterministica di separatori migliaia indipendentemente dalla versione ICU/CLDR di Node.js e Safari.
2. **Aggiunta `tsx` in `package.json` (`devDependencies`):**
   - Installare `tsx` come devDependency (`npm install -D tsx`) e verificare che `package.json` includa `"tsx"` in `devDependencies` (assieme a `"typescript"`, `"dependency-cruiser"`, `"vite-plugin-pwa"`).
   - Aggiungere in `package.json` `"scripts"`:
     - `"test:unit": "tsx --test"` (o wrapper esecutivo per `tests/*.test.ts`);
     - `"audit:deps": "npx depcruise src --config .dependency-cruiser.cjs"`.
3. **Refactoring `test_check.py`:**
   - **Lexer/Scanner delimitatori (sostituzione righe 25-31):** sostituire `check_delimiters(file_path, content)` con un parser a stati riga/colonna che salti:
     - commenti di linea `// ... \n` e commenti blocco `/* ... */`;
     - stringhe `'...'`, `"..."` con gestione escape `\`;
     - template literal `` `...` `` gestendo l'interpolazione `${ ... }` con stack di parentesi graffe;
     - regex literal `/.../` riconosciuti dopo operatori/delimitatori (`=`, `(`, `[`, `,`, `:`, `!`, `&`, `|`, `?`, `{`, `;`, `return`) per evitare falsi positivi come `src/logic/citation-cleaner.ts:13`.
   - **Validazione catalogo a `328` esercizi (righe 39-67):**
     - Validare i 6 file base (`chest.ts` 41, `back.ts` 51, `legs.ts` 79, `shoulders.ts` 36, `arms.ts` 58, `core.ts` 31 -> subtotale `296`).
     - Validare esplicitamente `src/data/exercises/clinical-knee.ts`: contare gli ID (`cli_01`..`cli_32`, attesi esattamente `32`), verificare unicita globale degli ID su tutto l'insieme (`328` unici, zero collisioni con i 296 base) e verificare `total_exercises == 328`.
     - Verificare la normalizzazione di `equipment` (segnalando incoerenze tipo `'A corpo libero'` vs `'Corpo Libero'`).
   - **Esecuzione Typecheck & Runner TS senza `shell=True` opaco:**
     - Invocare `./node_modules/.bin/tsx` (o `npx --no-install tsx`) per tutte le suite `tests/*.test.ts` (raccogliendo tutti gli esiti invece di nascondere failure successive o eseguendo tutti gli step con exit code cumulativo non-zero in caso di almeno un errore).
     - Aggiungere step espliciti in `test_check.py` per eseguire `npm run typecheck` (`tsc --noEmit`) e `npm run typecheck:tests` (`tsc -p tsconfig.test.json --noEmit`).
4. **Verifica Azione 0.1:** Eseguire `npm run typecheck`, `npm run typecheck:tests` e `py test_check.py` osservando `100%` PASS su tutti gli step.

---

#### Azione 0.2 — Fix Critici Clinici, Matematici & Sicurezza in `src/` (`[P0 - CRITICO]`)

**Problema verificato:** Il codice attuale presenta un bug clinico ad alto rischio in `periodization.ts:397` (esclusioni patologiche disattivate), bug matematici su edge case (`n=3` in Pearson, `f0` kg vs N, `RSI` ms vs s, `Infinity` balistico), una vulnerabilita XSS in `pdf-exporter.ts`, assenza di metadati DOI/OA/CEBM/JCR in `sources.ts` e dead code ingannevole in `rag/vector-store.ts`.

**Procedura passo-passo:**
1. **Fix Critico Clinico in `src/logic/periodization.ts`, `src/logic/session-builder.ts` e `src/hooks/useWorkoutWizard.ts`:**
   - Modificare la firma di `generateWorkoutProgram(params, riskProfile, selectedConditions = [])` in `src/logic/periodization.ts` affinche passi `selectedConditions` a riga 397:
     `const classified = classifyExercises(allExercises, selectedConditions);`
   - Aggiornare `src/hooks/useWorkoutWizard.ts:193-204` affinche passi esplicitamente `selectedConditions` a `generateWorkoutProgram`.
   - Rimuovere il fallback insicuro a `periodization.ts:583` (`availablePool.length > 0 ? availablePool : allExercises`): se `availablePool.length === 0`, restituire uno stato strutturato `error: 'NO_SAFE_EXERCISES_FOR_PROFILE'` che attivi `ErrorFallback` / messaggio clinico invece di includere esercizi controindicati.
   - Estendere `generateWorkoutProgram` (`periodization.ts:414-535`) per generare dinamicamente cicli da `4` a `24` (e `52`) settimane in base a `params.weeks` invece delle 6 fasi fisse da 12 settimane; propagare `isDeload` a `session-builder.ts` applicando un taglio esplicito `DELOAD_VOLUME_FACTOR = 0.6` (`-40%` serie arrotondato con `Math.max(1, Math.round(sets * 0.6))`).
   - In `src/logic/session-builder.ts:54-167, 278-280`: rimuovere l'hardcoding dei soli 9 ID ginocchio (`cli_01..06`, `cli_08..10`), selezionando dinamicamente dal pool filtrato per distretto/patologia, e normalizzare il check attrezzatura a riga `183-185` (`'Corpo Libero'` e `'A corpo libero'`, idealmente normalizzando gli 11 record in `src/data/exercises/clinical-knee.ts` a `'Corpo Libero'`).
   - In `src/logic/risk-analyzer.ts:53-60`: sostituire `.includes(normalize(rulePattern))` con matching su confini di parola (`\b...\b`) per evitare falsi positivi come `'row'` dentro `'narrow'`.
2. **Fix `src/physics/pap-stats-engine.ts` (`[ALTO]`):**
   - In `calculatePearsonCorrelation` (`:310, 349-353`): evitare `1.0 / Math.sqrt(n - 3)` per `n === 3`; richiedere `n >= 4` per il calcolo CI95% Fisher z (oppure per `n === 3` restituire `ci95: null` / `[-1, 1]` con flag esplicito `ciReliable: false` senza generare `NaN`).
   - Aggiungere filtraggio `Number.isFinite(v)` all'ingresso di `linearRegression` (`:232`), `calculatePearsonCorrelation` (`:303`), `calculatePairedTTest` (`:503`), `calculatePotentiationPercent` (`:594`, validando anche `baseline`), `evaluateSingleJumpMDC` (`:700-705`) e `decomposeRSI` (`:753-808`).
   - Proteggere `Math.sqrt(Math.max(0, sumXX - (sumX * sumX) / n))` a riga `279`, sostituire il numero magico `70` a riga `1053` con `const DEFAULT_REFERENCE_BODY_MASS_KG = 70;` e correggere `src/hooks/usePAPAnalysis.ts:101` passando `options.pooledSD` a `calculatePotentiationResponse` affinche `cohenD` venga calcolato correttamente.
3. **Fix `src/physics/power-curve.ts` (`[ALTO]`):**
   - Disambiguare il parametro `f0`: rinominare o introdurre firma esplicita `loadZeroKg: number` (`l0Kg`) o convertire esplicitamente `Newtons` in `kg` tramite `STANDARD_GRAVITY_MPS2` (`9.80665`), aggiornando JSDoc e chiamanti in modo che non vi sia mai errore di fattore `9.81`.
   - Aggiungere guardie `Number.isFinite(...) && > 0` su `f0`/`l0`, `v0`, `bodyMassKg` e sui punti di ingresso prima di calcolare `maxPlotLoad` e `step`.
4. **Fix `src/physics/physics-engine.ts` e `src/physics/test-registry.ts` (`[ALTO]`):**
   - Importare `STANDARD_GRAVITY_MPS2 = 9.80665` da `src/types/physics.ts:239` invece di ridefinire `GRAVITY_MPS2 = 9.81` (`:31`).
   - In `calculateRSI` (`:907-920`): rimuovere l'euristica pericolosa `jumpHeight > 3.0`, accettare parametri espliciti con unita dichiarate (`flightHeightM` o `jumpHeightCm` + `contactTimeMs` / `contactTimeSec`), validare `Number.isFinite` e `> 0`. Allineare `test-registry.ts:302-309` affinche alias `'tc (s)'` applichino conversione `* 1000` in millisecondi prima del clamp `[50, 1000]`.
   - Rimuovere tutte le emoji da `qualityLabel` in `physics-engine.ts:393-397` e `547-551` (sostituendo con etichette testuali tipo `'ECCELLENTE'`, `'BUONO'`, `'ATTENZIONE'`, `'CRITICO'`).
   - Aggiungere guardia `Number.isFinite(weeks) && weeks > 0 && weeks <= MAX_PROGRESSION_WEEKS` in `generateVBTProgression` (`:815-847`), correggere il conteggio `outlierCount` ed eliminare la doppia filtrazione IQR+MAD in `autoSelectRegressionVBT` (`:610-637`).
   - Allineare `src/features/analysis/useVbtAnalysis.ts` rimuovendo la propria copia semplificata di parser/OLS (`:153-475`) e delegando a `src/parser/` + `src/physics/physics-engine.ts` (in attesa dello spostamento dietro `apiClient` in Azione 0.5).
5. **Fix `src/physics/medicine-ball-physics.ts` (`[ALTO]`):**
   - Sostituire i controlli `isNaN(...)` a riga `62` e `79-82` con `!Number.isFinite(...)` su `mass`, `distance`, `releaseAngle`, `releaseHeight`, `pushDuration`.
   - Imporre limiti angolari sicuri (`MIN_RELEASE_ANGLE_DEG = 5`, `MAX_RELEASE_ANGLE_DEG = 85`, `cosTheta > EPSILON_DIVISION_GUARD`) per impedire `v0 = 0` e divisione per zero nella traiettoria a riga `130`.
6. **Fix Sicurezza XSS in `src/logic/pdf-exporter.ts` (`[ALTO]`):**
   - Creare `escapeHtml(value: unknown): string` (`&`, `<`, `>`, `"`, `'`) e applicarlo a **tutte** le interpolazioni stringa in `buildPrintDossierHtml` (`:24-645`), inclusi `athleteName`, `sport`, `goal`, `dayName`, `focus`, `ex.name`, `ex.notes`, `cleanedCitations`, `riskProfile.notes`.
   - Rimuovere la doppia chiamata a `printWindow.print()` (lasciare un solo trigger controllato su `onload` o `setTimeout`).
7. **Fix Schema `src/data/sources.ts` & Tipi `src/types/` (`[ALTO]`):**
   - Unificare `ScientificSource` (`src/types/rag.ts`) e `ScientificPaper` (`src/types/sources.ts`) in un solo contratto `ScientificSourceRecord` con campi opzionali/strutturati: `pmid?: string`, `doi?: string`, `isOpenAccess: boolean`, `accessTier: 'open_access' | 'premium_synthesis'`, `muscleTargets: readonly string[]`, `cebmLevel?: '1a' | '1b' | '2a' | '2b' | '3a' | '3b' | '4' | '5'`, `jcrQuartile?: 'Q1' | 'Q2' | 'Q3' | 'Q4'`, `practicalTakeaways?: string`.
   - Popolare deterministicamente i campi derivabili sui `322` record di `src/data/sources.ts` (es. `pmid` estratto dai 321 URL PubMed, `isOpenAccess` provvisorio fino a sync editoriale, e flag `doi: undefined` senza mai inventare DOI fittizi).
8. **Fix `src/rag/vector-store.ts` & `src/rag/*` (`[MEDIO]`):**
   - Correggere i 3 bug verificati in `vector-store.ts`: (a) non scartare token tecnici a 2 caratteri (`sj`, `dj`, `kg`, `cm`) nella tokenizzazione (`:148`), (b) risolvere il `documentName` reale dalla mappa `documents` invece di ``Documento ${chunk.documentId}`` (`:181,187,192`), (c) collegare `rag-worker.ts` / `parseUploadedFile` e o rimuovere il commento fuorviante `Cosine Sim Active` (`embedding: null`, `vectorScore: 0`) oppure isolare `src/rag/` dietro `RagApiAdapter` (Azione 0.5) cosi che `t7_rag_db` non persista mai dati clinici GDPR Art. 9 in chiaro nel browser.
9. **Scrittura Unit Test Baseline per i Motori (`tests/`):**
   - Aggiungere test `.test.ts` mirati per i fix critici appena eseguiti: `tests/periodization-clinical.test.ts`, `tests/physics-edge-cases.test.ts`, `tests/pdf-exporter-xss.test.ts`.

---

#### Azione 0.3 — Unificazione Shell, Control Room & Tier/Athlete Wiring in `src/App.tsx` (`[P0 - CRITICO]`)

**Problema verificato:** `src/App.tsx:249` passa `showNavigation={false}` a `GlobalNavigationShell`, rendendo inattivi `SidebarNav`, `BottomNav`, `TierUpgradeModal` (`TASK-008`), `ControlRoomView` (`TASK-010`) e `ViewStateContainer` (`TASK-009`). Nessuna delle 6 viste montate consuma `useTier`, `useAthleteContext`, `useBle` o `indexedDBService`. Un utente `tier1` puo aprire `#rag`, `AnalysisView` avanzato e scaricare Excel `.xlsx`.

**Procedura passo-passo:**
1. **Allineamento `AppModuleId` e `navigation-config.tsx`:**
   - In `src/types/tier.ts`:
     - Aggiungere `'silo1_pro'` a `DataSiloPartition` e aggiornare `resolveDataSilo()` in `src/context/TierContext.tsx:226-236` (`tier2 -> 'silo1_pro'`).
     - Includere `'companion_together'` e `'companion_movely'` in `TIER1_ALLOWED_MODULES` (e `'companion_movely'` in `TIER2_ALLOWED_MODULES` per la coerenza bridge con `#19`/`#20`).
     - Estendere `AppModuleId` con gli ID operativi della shell: `'roster' | 'calendar' | 'inbox' | 'profile' | 'devices' | 'subscriptions'` (oltre a `'physio_rehab' | 'research_hub'`).
   - In `src/components/layout/navigation-config.tsx:66-134`:
     - Separare `'sources'` (`Libreria Fonti`, `requiredTier: 'tier1'`) da `'rag'` (`AI Studio & RAG`, `requiredTier: 'tier3'`), eliminando l'accorpamento errato sotto `'community'` Tier 2.
     - Aggiornare la descrizione di `'catalog'` da `'296 esercizi'` a `'328 esercizi'` (riga `80`).
2. **Attivazione `GlobalNavigationShell` + `ControlRoomView` come `#home` in `src/App.tsx`:**
   - Impostare `DEFAULT_ACTIVE_MODULE: AppModuleId = 'cockpit'` (mappando `#home`, `#cockpit`, `""` -> `'cockpit'`, e mantenendo i sinonimi `#catalog`, `#wizard`, `#programmazione`, `#analysis`, `#analisi`, `#sources`, `#fonti`, `#rag`, `#favorites`, `#preferiti`, `#nutrition`, `#nutrizione` per compatibilita `manifest.json`).
   - Rimuovere la barra custom desktop a 6 schede (`App.tsx:252-302`) e la `<nav className="bottom-nav">` legacy (`App.tsx:304-326`).
   - Passare `showNavigation={true}`, `activeModule`, `onModuleChange` (con controllo obbligatorio `isModuleAllowed` anche su `hashchange` per bloccare deep-link bypass!), `favoritesCount` (formattato con `formatBadgeCount` da `navigation-config.tsx:141`) e `alertCount` a `<GlobalNavigationShell>`.
   - Montare `<ControlRoomView />` per il modulo `'cockpit'` collegando `onNavigateModule`, `onStartSession` e `onInspectCard` al router applicativo.
   - Passare `onProfileClick` a `GlobalHeader` (`GlobalHeader.tsx:166-210`) aprendo almeno un menu/drawer Profilo & Stato Sessione.
3. **Role & Clinical License Switcher in `TierBadgeSwitcher.tsx` & `TierContext.tsx`:**
   - In `src/context/TierContext.tsx:43`: sostituire `DEFAULT_SIMULATOR_ENABLED = true` con `export const DEFAULT_SIMULATOR_ENABLED = !import.meta.env.PROD;` (mantenendo override esplicito nei test unitari via prop `simulatorEnabled`).
   - In `src/components/layout/TierBadgeSwitcher.tsx`:
     - Correggere il footer del popover affinche legga dinamicamente `permissions` (`maxAthletes`, `canExportRawExcel`, `canAccessMultiStaffBunker`, `dataSilo`) da `useTier()` invece dei valori statici Tier 1.
     - Quando `simulatorEnabled === true`, renderizzare selettori `<select>` / toggle per `role` (filtrati su `ALLOWED_ROLES_BY_TIER[tier]`) e `hasClinicalLicense` (quando `canHoldClinicalLicense(role)` e vero), cosi da poter collaudare in live browser `TeamHealthAlertsBanner`, `researcher` Silo 3 e le guardie cliniche.
   - In `src/components/layout/ContextSelectorDropdown.tsx:547-590`: nascondere la tab `"Squadre (0)"` quando `enforceSingleAthlete === true` (`tier1`), mostrando uno stato non commutabile coerente.
4. **Enforcing Tier Gating & Wiring sulle 6 Viste Attive:**
   - **Router `App.tsx`:** se l'utente tenta di aprire `'rag'` in `tier1` o `tier2`, aprire `TierUpgradeModal` (`requiredTier: 'tier3'`) e non renderizzare `RagView`.
   - **`CatalogView.tsx`:** importare `useTier()`, `useAthleteContext()`, `ViewStateContainer`. Nascondere/bloccare il pulsante `"Aggiungi"` (`MultiParamFilterBar`) e `AddExerciseModal` quando `isTier1 === true` (`!canAddCustomExercise`). Evidenziare/filtrare le eventuali controindicazioni se `selectedAthlete` ha status `'rehab' | 'injured' | 'caution'`.
   - **`ProgrammingView.tsx` & `WorkoutWizardView.tsx` / `ProgramActionsBar.tsx`:** importare `useTier()` e `useAthleteContext()`. In `tier1`, non esporre il generatore anamnestico avanzato Tier 2 ma una vista base/preview per schede preset (`PrebuiltProgramsCatalog` placeholder fino a `TASK-020`). Su `WorkoutWizardView.tsx:872,1387` e `ProgramActionsBar.tsx:72-85`, disabilitare il pulsante `Excel (.xlsx)` se `!canExportExcel` aprendo `TierUpgradeModal`. Inizializzare l'atleta del wizard da `selectedAthlete?.fullName` (al posto di `'Atleta Esempio'` a `useWorkoutWizard.ts:66`) reagendo al cambio contesto.
   - **`AnalysisView.tsx` & `useVbtAnalysis.ts`:** importare `useTier()`, `useAthleteContext()`, `useBle()`, `ViewStateContainer`. Applicare un gate esplicito quando `!canAccessBiomechanics` (mostrando vista base goniometrica/informativa in `tier1` + CTA upgrade per VBT F-V / upload encoder / PAP), sostituire `'Mario Rossi'` (`useVbtAnalysis.ts:97`) con `selectedAthlete?.fullName`, e sottoscrivere `liveTelemetry` di `useBle()` per alimentare in tempo reale i punti VBT quando il simulatore o il sensore BLE e attivo (e mostrare `connectionError` / stato iOS in `BleStatusPill.tsx:80-95`).
   - **`SourcesView.tsx`:** importare `useTier()` e `ViewStateContainer` per separare la UI Open Access (Tier 1) dalle future sintesi Pro (Tier 2) e bollini CEBM/JCR (Tier 3).
   - **`FavoritesView.tsx` & `useFavorites.ts`:** migrare la persistenza da `window.localStorage` grezzo a `IndexedDBService` (`STORE_FAVORITES_CACHE` in `src/services/storage/indexeddb.ts`) con migrazione automatica una-tantum delle chiavi legacy `t7_favorites` e scoping per `userId` / `siloPartition` (bloccando `customExercises` in `tier1`).
5. **Bonifica Dead Code & Ripristino Feature Orfane:**
   - Eliminare i `7` file stub di re-export inutilizzati: `src/components/analysis/DataAnalysisView.tsx`, `src/components/exercises/ExerciseCard.tsx`, `src/components/exercises/ExerciseCatalogView.tsx`, `src/components/favorites/FavoritesView.tsx`, `src/components/rag/RAGKnowledgeView.tsx`, `src/components/sources/ScientificSourcesView.tsx`, `src/components/vbt/VBTAnalysisView.tsx`.
   - Eliminare il duplicato `src/components/exercises/ExerciseDetailModal.tsx` (433 righe) mantenendo solo `src/features/catalog/ExerciseBiomechanicsModal.tsx`.
   - Integrare `PAPAnalysisView` (`src/components/pap/PAPAnalysisView.tsx`) come sotto-tab di `AnalysisView.tsx` (per Tier 2/3, dietro `canAccessBiomechanics`) dopo il fix `pooledSD` in `usePAPAnalysis.ts`.
   - Rimuovere i 2 hook legacy obsoleti non usati (`src/hooks/useRAGKnowledge.ts`, `src/hooks/useVBTAnalysis.ts`) e spostare/marcare come deprecati i 38 test `.js` legacy che puntano a `../js/` rimosso.

---

#### Azione 0.4 — Fix UI/UX Mobile (`390px`), Accessibilita & PWA Build Hygiene (`[P0 - CRITICO]`)

**Problema verificato:** Su viewport mobile `390x844`, `GlobalHeader` va su 2 righe (`100.55px`) ma `<main>` compensa solo `64px`; la `.bottom-nav` a 6 tab sborda a `415.26px` troncando `"Prefe..."`; mancano media query per `.vbt-dashboard-grid` e `.rag-dashboard-grid`; diverse pill/bottoni sono `< 44x44px`; `6/6` modali montate mancano di focus trap; e in produzione Vite serve `public/sw.js` (`v121`), `public/css/style.css` stantio, `manifest.json` spostato sotto `/assets/`, icone `.png` che sono JPEG `1024x1024` ed emoji in `offline.html`.

**Procedura passo-passo:**
1. **Fix Mobile Layout & Header Height Compensation (`390px`):**
   - Attivando `BottomNav.tsx` (`showNavigation={true}` in Azione 0.3), si ottiene la barra a 5 tab primarie + `"Altro"` con `minHeight: 48px` e zero overflow a `390px`. Aggiornare comunque `css/style.css:3876-3925` (`.bottom-nav` / `.bottom-nav-item`) con `overflow-x: auto`, `min-width: 0`, `white-space: nowrap; text-overflow: ellipsis` per sicurezza.
   - In `GlobalNavigationShell.tsx:26,176`: aggiungere un `ResizeObserver` sul container di `GlobalHeader` che aggiorni una CSS custom property `--t7-header-height` applicata come `paddingTop` a `<main>` (fallback `64px` su SSR/desktop), eliminando ogni sovrapposizione sotto `1024px`.
   - In `css/style.css`: aggiungere regole responsive sotto `@media (max-width: 768px)` per `.vbt-dashboard-grid`, `.rag-dashboard-grid` e `.catalog-grid` (`grid-template-columns: 1fr`), rimuovendo gli inline `gridTemplateColumns` rigidi da `AnalysisView.tsx:97-103`, `RagView.tsx:151-156`, `CatalogView.tsx:134` e `FavoritesView.tsx:204`.
   - Rimuovere i `<main>` annidati dentro `AnalysisView.tsx` e `RagView.tsx` sostituendoli con `<section>` / `<div>` (un solo `<main>` per pagina in `GlobalNavigationShell.tsx`).
   - Uniformare il background token `--bg-body` a `#080c16` (o `#0b0e14` unico) e rendere opachi i popover (`TierBadgeSwitcher`, `ContextSelectorDropdown`, `BleStatusPill`) con `backgroundColor: 'rgba(15, 23, 42, 0.98)'` e `backdropFilter: 'blur(16px)'`.
2. **Touch Target `>= 44x44px` & Testi UI:**
   - Portare a `minWidth: 44px; minHeight: 44px` il bottone Profilo (`GlobalHeader.tsx:19,178-179`, da `36x36`), `TierBadgeSwitcher.tsx:18,176` (da `32px`), `BleStatusPill.tsx:24,224` (da `32px`), `ContextSelectorDropdown.tsx:20,426` (da `40px`) e tutti i bottoni di chiusura/azione nelle modali (`32x32` -> `44x44`).
   - In `FavoritesView.tsx`: correggere singolare/plurale (`` count === 1 ? '1 esercizio salvato' : `${count} esercizi salvati` ``).
   - In `WorkoutWizardView.tsx`: mappare le chiavi categoria patologie da `snake_case` (`arti_inferiori`, `post_chirurgiche`, ecc.) a label leggibili in italiano tramite dizionario costante.
3. **Accessibilita Modali (`useModalDialog`):**
   - Estrarre la logica WAI-ARIA di `TierUpgradeModal.tsx:68-119` in `src/hooks/useModalDialog.ts` (focus trap `Tab`/`Shift+Tab`, ripristino focus sull'elemento trigger alla chiusura, chiusura su `Escape`, `body.style.overflow = 'hidden'`).
   - Applicare `useModalDialog` + `role="dialog"` + `aria-modal="true"` + `aria-labelledby` + `aria-label` sui bottoni close a tutte le 6 modali attive: `ExerciseBiomechanicsModal`, `PaperDetailModal`, `AddExerciseModal`, `ExerciseSwapModal`, Info RAG Modal (`RagView.tsx:453-536`) ed Edit Exercise Modal (`ExerciseContextMenu.tsx:218-476`).
4. **PWA Build Hygiene (`vite.config.ts`, `sw.js`, `manifest.json`, `offline.html`, `icons/`):**
   - **Eliminare la doppia sorgente root vs `public/`:** rimuovere `public/sw.js` (`v121`) e `public/css/style.css` (stale 134KB), mantenendo `src/sw.ts` (o unico `sw.js`) e importando `css/style.css` esclusivamente dal bundle Vite (`src/main.tsx`).
   - **Attivare `vite-plugin-pwa` (`^0.20.0`) in `vite.config.ts`:** configurare `VitePWA({ strategies: 'injectManifest', srcDir: 'src', filename: 'sw.ts', registerType: 'prompt', manifest: false })` cosi che `self.__WB_MANIFEST` precachei automaticamente tutti gli asset hashati `dist/assets/*.js` e `dist/assets/*.css`.
   - **Servire `manifest.json` a percorso fisso:** spostare `manifest.json` in `public/manifest.json` (referenziato con `<link rel="manifest" href="./manifest.json">` in `index.html`) impedendo a Vite di rinominarlo in `/assets/manifest-*.json` e mantenendo validi i percorsi relativi `./index.html` e `./icons/*`. Impostare `"orientation": "any"` in `manifest.json:8` per supportare tablet/desktop 16:9.
   - **Hardening `sw.ts`:** verificare `if (response.ok)` prima del caching HTML (`:94-98`), aggiungere `.catch()` nelle route Cache-First (`:113-119`) con fallback controllato verso `offline.html`, e usare `skipWaiting()` solo su messaggio esplicito `SKIP_WAITING` per non rompere chunk lazy attivi su tab aperti.
   - **Pulizia `offline.html` & Icone PNG reali:** rimuovere le emoji U+1F4E1 (`:65`) e U+1F504 (`:73`) da `offline.html` sostituendole con SVG inline/testo e allineare `<meta name="theme-color" content="#080c16">`. Rigenerare `public/icons/icon-180.png` (`180x180`), `icon-192.png` (`192x192`), `icon-512.png` (`512x512`) e `icon-maskable-512.png` (`512x512`) come **veri file PNG** (signature `89 50 4E 47`), rimuovendo i file JPEG rinominati.

---

#### Azione 0.5 — Thin-Client Black-Box Service Boundary `ADR-01` (`[P0 - CRITICO]`)

**Problema verificato:** Tutto il codice di calcolo proprietario (`src/physics/*`, `src/logic/risk-analyzer.ts`, `src/logic/periodization.ts`, `src/rag/*`) gira direttamente nel client React senza un layer HTTP/API Gateway ne un worker per `SyncQueueService`.

**Procedura passo-passo:**
1. **Creazione `src/services/api/`:**
   - `src/services/api/api-client.ts`: wrapper `fetch` tipizzato con injection automatica di `Authorization: Bearer <accessToken>`, `X-Club-Tenant-ID`, `Idempotency-Key` (UUID v4 per mutazioni), timeout configurabile, refresh token automatico su `401` e mapping normalizzato errori (`401`, `403`, `409`, `422`, `429`, `503`).
   - `src/services/api/contracts.ts`: DTO Request/Response allineati 1:1 a `architecture-blueprint/03-database-silos-and-api-contracts/api-contracts-spec.json`.
   - `src/services/api/adapters/`: interfaccia `T7BackendGateway` con due implementazioni selezionate da `VITE_USE_CLOUD_BACKEND`:
     - `CloudRunHttpAdapter`: chiama `/api/v1/*` sul server "Scatola Nera";
     - `LocalSimulationAdapter`: isola le chiamate locali ai motori esistenti esclusivamente per sviluppo/offline demo controllato, marcando esplicitamente ogni risposta con `executionSource: 'LOCAL_SIMULATION_DEV_ONLY'`.
   - `src/services/api/sync-drain-worker.ts`: collega `SyncQueueService` (`src/services/storage/sync-queue.ts`) agli eventi `window.addEventListener('online', ...)` e a un flush controllato verso `T7BackendGateway` con exponential backoff e rimozione da coda solo su `2xx`.
2. **Governance Architetturale tramite `dependency-cruiser`:**
   - Creare `.dependency-cruiser.cjs` sfruttando `"dependency-cruiser": "^18.6.0"` gia presente in `package.json:26`.
   - Imporre la regola `no-direct-ip-engine-import`: vietare a `src/features/**` e `src/components/**` qualsiasi import diretto da `src/physics/**`, `src/logic/risk-analyzer.ts`, `src/logic/periodization.ts` o `src/rag/**`, consentendone l'uso esclusivamente tramite `src/services/api/adapters/LocalSimulationAdapter.ts` (e tipi puri in `src/types/`).

---

### FASE 1 — Rettifica Architetturale della Roadmap, Dipendenze Tecniche e Allineamento Documentale

#### Azione 1.1 — Decisioni Tecnologiche & Librerie `package.json`

`package.json` contiene attualmente solo 4 dipendenze runtime (`react`, `react-dom`, `chart.js`, `exceljs`). Prima di avviare le Wave B..D, adottare la matrice vincolante seguente (tutte le librerie pesanti vanno isolate con dynamic `import()` e `vite.config.ts` `manualChunks`):

| Dominio / Task | Librerie da Aggiungere in `package.json` | Policy Browser, iOS Safari PWA & ADR-01 | Fallback Esplicito Obbligatorio |
| :--- | :--- | :--- | :--- |
| **3D & FEA Viewer** (`TASK-017`, `019`) | `three`, `@types/three` + decoder Draco self-hosted in `public/draco/` (`draco_decoder.wasm`, `draco_wasm_wrapper.js`) | Max 8 contesti WebGL su iOS Safari: chiamare sempre `renderer.dispose()`, `geometry.dispose()`, `material.dispose()` su unmount modale. Zero mesh `.glb` in precache SW (solo runtime LRU cache). FEA solo viewer mappe scalari dal server (`MPa`/`N`). | Diagramma anatomico SVG 2D multi-vista fino a disponibilita CDN `.glb` o su loss contesto WebGL. |
| **Video & Pose Estimation** (`TASK-018`, `019`, `024`, `025`, `027`) | `@mediapipe/tasks-vision` (Worker + `OffscreenCanvas`), `mp4-muxer` / `mp4box.js` (solo per clip brevi `<100MB`), `hls.js` (streaming 4K desktop) | **Vietato** stream raw 1080p60 a Cloud Run con target `<45ms`: estrarre landmark 2D on-device (30/60fps `ideal`, mai `exact: 60`) e inviare solo JSON landmark (`~2 KB/frame`) al server. Multi-cam `TASK-019` limitato a max 2 stream simultanei sincronizzati con `requestVideoFrameCallback` + offset JSON. Watermark canvas solo deterrente UI; watermarking vincolante server-side/HLS-DRM. | iOS Safari / low-end: step frame approssimato con `requestVideoFrameCallback`, calibrazione 4-punti obbligatoria (mostra `--` per `STEP (m)` / `10 M TIME` se non calibrato), transcoding server Cloud Run/FFmpeg per file pesanti. |
| **Export Multi-Formato** (`TASK-020`, `021`, `028`, `036`, `037`) | `jspdf` (PDF binario offline-first statico), `docx` (solo se confermato export Word offline Tier 2); mantenere `exceljs` (`^4.4.0`) via dynamic `import('exceljs')` | Sostituire `window.open` + `document.write` di `pdf-exporter.ts` per i download PWA standalone su iOS. Assert programmatico `protected: false` (zero `worksheet.protect()`) su tutti gli `.xlsx` (Regola 05). `.pptx` (`pptxgenjs` o server `Engine 5`) delegato a Cloud Run `Engine 5` (`/api/v1/club/analysis/export-dossier`) per evitare OOM iOS su squad dataset 30 atleti. | Se offline in Tier 2/3, coda export via `SyncQueue` o download locale `.xlsx`/`.csv`/`.pdf` senza blocco UI. |
| **Document Parsing & Audio** (`TASK-029`, `030`, `031`, `038`) | `pdfjs-dist` (worker self-hosted) per sola visualizzazione/estrazione leggera Tier 2 | **Vietato** eseguire Whisper WASM, OCR, chunking clinico o `pgvector` nel client (iOS tab cap ~384 MB e violazione `ADR-01` / GDPR Art. 9). `MediaRecorder` deve rilevare MIME cross-platform (`audio/mp4` su iOS Safari, `audio/webm` su Chromium) e inviare a Cloud Run `Engine 4` (`POST /api/v1/club/analysis/universal-upload`). | Su documenti non testuali offline, accodamento upload crittografato in `SyncQueue` (esclusi referti Art. 9 non autorizzati). |
| **Hardware & Web Bluetooth** (`TASK-006`, `025`, `040`) | Nessuna libreria esterna (`navigator.bluetooth` nativo con `BlePlatformCapabilityBanner`) | iOS/iPadOS Safari e PWA iOS **non supportano Web Bluetooth**. In `BleContext.tsx`, sostituire check `name.includes('t7')` con verifica GATT Service UUID + `POST /telemetry/t7-device-handshake` e implementare `parseT7LactatePacket` per `LactateAnalyzerTelemetryFrame`. | Su iOS Safari / Firefox e hardware non-BLE (Garmin, Catapult, Kistler/Hawkin): banner esplicito con 2 fallback reali — (1) Companion Native Bridge / Cloud Sync, (2) Import manuale step-test / CSV-XLSX. |

---

#### Azione 1.2 — Riconciliazione Documentale (`IMPLEMENTATION_ROADMAP.md`, Regola 08, Registry, OpenAPI & Prisma)

Prima di assegnare i task della Wave B, aggiornare i documenti di governance nel modo seguente:

1. **Riconciliazione `IMPLEMENTATION_ROADMAP.md`:**
   - **Indice TOC (righe 15-17):** aggiornare `TASK-009` e `TASK-010` a `[x]` (`10 [x]` completate, `35 [ ]` aperte da `TASK-011..045`).
   - **Refusi Sprint Log & Test (righe 127, 849, 850):** correggere riga `127` da `tests/layout-shell.test.ts` a `tests/ui-states.test.ts`; riga `849` commit hash `TASK-008` da `faece7b` a `27fb205`; riga `850` `RE-ARCHITECT` da `*In Corso*` a `[x] Completato (acb739c)`. Aggiungere i campi obbligatori (`Dipendenze`, `Riferimenti Architetturali`, `Vincoli di Sicurezza`) anche a `TASK-001..008`.
   - **Contraddizione AI Tier 1 (`TASK-020` vs `FLOW-3A`):** stabilire ufficialmente **zero chiamate AI e zero RAG in Tier 1** (`TASK-020`, `FLOW-3A`): i box informativi dei programmi pre-confezionati usano testi statici pre-redatti inclusi nei preset JSON offline. Aggiornare `FLOW-3A` e `MASTER-FLOWCHART-REGISTRY.md:94` di conseguenza.
   - **Contraddizione RAG Tier 2 (`TASK-018`, `FLOW-2B` vs Regola 08, `TASK-021`):** rimuovere ogni riferimento a *"RAG 70% su 322 paper"* da `TASK-018` e `FLOW-2B`. In Tier 2 esiste esclusivamente *AI Coach 70% server-side con grounding deterministico sui metadati* (`NO RAG vettoriale`, riservato a Tier 3).
   - **Correzioni puntuali sui Task:**
     - `TASK-011`: allineare PAR-Q+ positivo a `MEDICAL_CAUTION` (`cautionMode: true`, non hard-block dell'account), aggiungere Age Gate `>= 18`, dati antropometrici per BMR server-side e segregazione rigorosa `Codice Azienda` Movely (zero payload sanitari verso tenant HR Movely).
     - `TASK-012`: aggiungere `FNOMCEO` agli Albi, sostituire `ONB` con `FNOB`, distinguere `FNOFI` da `TSRM-PSTRP`, declassare `ORCID ID` a identificativo accademico (mai abilitante ad atti sanitari Art. 348 c.p.), e uniformare `MAX_ATHLETES_TIER2 = 50` eliminando la dicitura *"portafoglio illimitato"* in `07-software-2-flow-1b-pro-onboarding.md:22`.
     - `TASK-014`: definire mapping deterministico dai 4 stati `AthleticAvailabilityStatus` (`fit | caution | rehab | injured`) ai 3 colori Semaforo RTP (`fit -> verde`, `caution/rehab -> giallo`, `injured -> rosso`), sostituire il simbolo inesistente `ImpactCalculator` con `src/logic/risk-analyzer.ts` (`analyzeRiskProfile`, `classifyExercises`) dietro gateway `POST /api/v1/clinical/triage-impact`, e separare le viste contrattuali/economiche da quelle EMR cliniche.
     - `TASK-017`: allineare il catalogo a `328` esercizi (`296 + 32 cli_01..cli_32`) e estendere `ExerciseBiomechanicsModal.tsx` invece di duplicare `ExerciseDetailModal.tsx`.
     - `TASK-021`: correggere `"cutoff binario"` in `"classificatore ternario"` (`EXCLUDED | ADAPTED | AVAILABLE`), correggere typo `MacrocylePeriodizationView.tsx` -> `MacrocyclePeriodizationView.tsx`, e imporre RBAC `isClinicalStaff(role)` per distinguere PT/Coach non sanitari da Fisioterapisti/Medici (Art. 348 c.p.).
     - `TASK-022`: aggiungere sottocicli infrasettimanali/congestionati, costante `MINUTES_STARTER_THRESHOLD = 60`, firma/RBAC clinico su `RtpRehabProtocolPlanner.tsx` e integrare il drawer Chatbot 24/7.
     - `TASK-023`: unificare `src/types/readiness.ts` sui **4 domini ufficiali** (`physiologicalScore`, `neurocognitiveScore`, `neuromuscularScore`, `loadToleranceScore`) rimuovendo il residuo `70%` a riga 74, fissare `PVTB_LAPSE_THRESHOLD_MS = 355` (`1000-4000 ms` ISI), gestire matematicamente `MAD = 0` (fallback `1.2533 * MeanAD` -> `0`) e `< 7` campioni (`CALIBRATING_BASELINE`), e cambiare l'obiettivo da *"sub-millisecondo"* a *"risoluzione millisecondo (`rAF + pointerdown`) con invalidazione `visibilitychange`"*.
     - `TASK-025`: vietare stima lattato ematico `2.0/4.0 mmol/L` dalla sola FC BLE (richiedere campioni `{ step, externalLoad, hrBpm, bloodLactateMmolL }` o etichettare come proxy di deflessione FC non calibrata); correggere `10-...md:219` rimuovendo la selezione forzata del primo atleta su `403`.
     - `TASK-026`: allineare gating encoder multi-vendor (`Vitruve`, `GymAware`, `ForceDecks`) a Tier 3 (o emendare esplicitamente `FLOW-4B` per upload manuale Tier 2), introdurre `bodyMassKg` nei sollevamenti con massa corporea (squat/jump) e consolidare con `src/physics/` + `src/parser/`.
     - `TASK-029` / `TASK-032`: estrarre un unico servizio/adapter server `RagIngestionService` e separare i tipi `ConfidentialityLevel` condivisi in `src/types/rag.ts`.
     - `TASK-034`: correggere `MASTER-FLOWCHART-REGISTRY.md:66` da `Silo 2` a **`Silo 1 Pro`**, e aggiungere `'program_template' | 'local_study_note'` in `FavoriteItemType` (`src/services/storage/types.ts:87`).
     - `TASK-035`: **eliminare `MedicalSecretRlsFilter.ts` come meccanismo di sicurezza client-side**. Spostare `ltree`, `tsvector`, `pgvector` e `FORCE ROW LEVEL SECURITY` al server PostgreSQL Silo 2; il client esegue solo UI rendering di record gia filtrati dal server e purge della cache locale al cambio sessione/ruolo.
     - `TASK-036` / `TASK-037`: aggiungere `sex` e `ageYears` in `BodyMetricsEntry` / `JacksonPollock7` (`src/types/nutrition.ts`), definire i parametri di riferimento bivariati Piccoli per le ellissi BIVA, risolvere la contraddizione caffeina (`16:00` qualsiasi caffeina vs `17:00 > 200 mg`), e proteggere `EA = (EI - (EEE - REE_training)) / FFM` da `FFM <= 0`, `NA` DEXA e finestra rolling 3d/7d.
     - `TASK-038`: riutilizzare `LEA_THRESHOLD_KCAL_KG_FFM = 30.0` (`src/types/nutrition.ts:11`) evitando duplicazione, e sostituire la chiamata diretta browser a `https://api.wetestyoutrust.com/v1/batches/{batch_id}` con proxy server Corsia 3 + `antidoping_batch_registry` Silo 2 (`PENDING_VERIFICATION` fail-safe).
     - `TASK-041`: vietare qualsiasi script o banner pubblicitario (`TierGatedAdBanner`) in viste contenenti anamnesi, PAR-Q+, referti o nutrizione clinica (GDPR Art. 9).

2. **Riconciliazione `.agents/rules/08-miro-architecture-blueprint.md` & `MASTER-FLOWCHART-REGISTRY.md`:**
   - Aggiornare Regola 08 riga `52` sostituendo la vecchia mappa a 18 flowchart (`Col 6 = Movely/Physio/Medical Room`) con la struttura reale a **7 Colonne + Companion**: Col 5 = Libreria Fonti (`#05/#11/#17`), Col 6 = Preferiti Multi-Tier (`#06/#12/#18`), Col 7 = Diario Nutrizione (`#23/#24/#25`), piu Companion `#19..#22`.
   - Aggiungere nei capitolati Col 5 (`05`, `11`, `17`) una nota esplicita di governance che spieghi la ridenominazione storica dei file slug (`together-social-b2c`, `together-pro-business`, `tactical-video-cv`).
   - Standardizzare la dimensione dei vettori `pgvector` in Silo 2 tra `17-...md` (`vector(1536)`) e `18-...md` (`VECTOR(768)` `@google/genai` `gemini-embedding-2`): adottare **`VECTOR(768)` con `gemini-embedding-2` + indice HNSW** su entrambi i capitolati (o un unico `1536` esplicito) per evitare migrazioni incompatibili.

3. **Riconciliazione `api-contracts-spec.json` & Schemi Prisma (`silo1`, `silo2`, `silo3`):**
   - **Tabella di Mapping Ruoli Canonica (4 layer):** unificare in `src/types/tier.ts`, Prisma `Silo 1` (`UserRole`), Prisma `Silo 2` (`ClubStaffRole`) e Capitolati `R1..R5` aggiungendo `DIETITIAN`, `SPORTS_DOCTOR`, `CLUB_NUTRITIONIST` / `NUTRITIONIST` e `ADMIN` negli enum Prisma mancanti, oltre a `registryType` (`FNOFI | TSRM_PSTRP | FNOB | FNOMCEO`) e `alboNumber`.
   - **Mapping `TacticalRole`:** allineare i codici inglesi di `src/types/athlete.ts` (`full_back`, `winger`) ai codici di `api-contracts-spec.json` (`TERZINO_FLUIDIFICANTE`, `ALA_ATTACCO`) tramite mapper tipizzato.
   - **Nuovi Modelli Prisma mancanti:** aggiungere in `Silo 1` (`pro_profiles`, `compliance_dossiers`, `user_favorites`, `pro_favorite_folders/tags/pointers`, `user_body_measurements`, `sweat_rate_logs`, `client_nutrition_anamnesis`, `client_body_composition_bia`, `study_notes` metadata); aggiungere in `Silo 2` (`club_favorite_trees/items/embeddings`, `team_scientific_rag`, `weekly_scientific_bulletins`, `athlete_clinical_nutrition_vault`, `athlete_energy_availability_timeseries`, `athlete_dexa_bia_records`, `antidoping_batch_registry`, `clinical_red_flags_override_log`).
   - **Nuovi Endpoint OpenAPI in `api-contracts-spec.json`:** censire `POST /api/v1/analysis/angles-calculate`, `POST /api/v1/pro/analysis/live-session`, `POST /api/v1/pro/analysis/wearable-t7/lactate`, `POST /api/v1/pro/analysis/share-1to1`, `POST /api/v1/telemetry/t7-device-handshake`, `POST /api/v1/vbt/pap-analysis`, `POST /api/v1/video/analyze-biomechanics` (esteso con array `frames[]`, `events[]`, `gctMs`, `flightMs`, `stepLengthM`, `tenMeterTimeS`, `sprintProfile`, `strideWaveformRL[]`), `POST /api/v1/club/analysis/universal-upload`, `POST /api/v1/club/rag/query-and-verify`, `POST /api/v1/club/rag/verify-workout-plan`, `POST /api/v1/club/analysis/export-dossier`, `GET/POST /api/v1/sources/*`, `GET/POST /api/v1/favorites/*`, `GET/POST /api/v1/nutrition/*`, `GET/PATCH /api/v1/profile/*`, `POST /api/v1/sso/bridge-token`, `GET/POST /api/v1/subscriptions/*`, `GET/SSE /api/v1/club/chatbot/stream`.

---

#### Azione 1.3 — Inserimento Task/Moduli Mancanti & Integrazione Continua (Sostituzione `TASK-043`)

Inserire nella Roadmap prima dell'esecuzione delle Wave parallele i seguenti task infrastrutturali e funzionali mancanti:

| Nuovo Task ID | Titolo | Dipendenze | Scopo Prescrittivo |
| :--- | :--- | :--- | :--- |
| **`TASK-010B`** | Auth, Sessione JWT & Role/License Layer | `TASK-004`, `Fase 0` | Implementa `AuthContext` (`AuthSession`, `JwtClaims`, login/logout, refresh token a `900s`, WebAuthn stub, gestione `401`), disattiva `simulatorEnabled` in `PROD` (`TierContext`) e collega `onProfileClick` in `GlobalHeader`. |
| **`TASK-010C`** | Thin-Client API Gateway Adapter & Sync Drain Worker (`ADR-01`) | `TASK-003`, `TASK-010B` | Consolida `src/services/api/` (`apiClient`, `CloudRunHttpAdapter`, `LocalSimulationAdapter`, `SyncDrainWorker`), attiva `.dependency-cruiser.cjs` e migra `useVbtAnalysis`/`useWorkoutWizard` dietro il gateway. |
| **`TASK-010D`** | Shared Cross-Cutting Primitives | `TASK-004`, `TASK-008`, `TASK-009` | Implementa i 5 componenti trasversali (`RbacFeatureGate`, `UnifiedExportService`, `VideoTimelineCanvas`, `AthleteScopedStorage`, `ClinicalRedFlagAlert`) + `useModalDialog` per azzerare duplicazioni in `TASK-011..042`. |
| **`TASK-019B`** | Club Workgroups, Batch Multi-Upload & Telestrator (`FLOW-2C`) | `TASK-019` | Implementa `BatchMultiAthleteUploader.tsx` (max 30 atleti), `ClubWorkgroupsManager.tsx` e `VectorTelestratorOverlay.tsx` omessi dai target file originali di `TASK-019`. |
| **`TASK-035B`** | Physio Rehab ROM, Scala VAS & Protocolli `cli_01..32` (`ex-#12`) | `TASK-014`, `TASK-024`, `TASK-010D` | Workflow dedicato `physiotherapist` (Tier 2/3) per serie longitudinali VAS (`0-10`), ROM articolare post-seduta e criteri di avanzamento `RtpPhase` collegati a `ClinicalKneePrescription`. |
| **`TASK-038B`** | Silo 3 Research Hub (`M10`) & Opt-In GDPR ETL (`ex-#18`) | `TASK-013`, `TASK-014`, `TASK-028` | Vista `ResearchHubView` esclusiva ruolo `researcher` (`silo3_research`), UI di consenso granulare/revoca `optInResearchWarehouse` e contratto ETL anonimizzato HMAC-SHA256 (`DeidentifiedResearchAthlete`). |

**Sostituzione dell'anti-pattern `TASK-043` ("Big-Bang Integration"):**
- Abolire il rinvio del cablaggio di 33 task alla fine (`TASK-043`).
- Configurare `vite.config.ts` gia in **Wave A** con `manualChunks` (`vendor-react`, `vendor-charts`, `vendor-excel`, `vendor-three`) e una mappa centrale di rotte `React.lazy(() => import(...))` avvolta in `<Suspense fallback={<LoadingSkeleton />}>` e `<ViewStateContainer>`.
- **Regola di Wave:** ogni task di feature in **Wave B, C, D** include nel proprio Definition of Done il cablaggio immediato della propria rotta/tab/drawer in `src/App.tsx` + `navigation-config.tsx` con protezione `RbacFeatureGate`.
- La vecchia `TASK-043` viene convertita in **`TASK-043R` (Audit Finale Lazy Chunks, Deep-Link & Bundle Budget)** in Wave E.

---

## SEZIONE 6 — Nuova Sequenza Ottimizzata di Esecuzione in Wave Parallele (`TASK-011`..`TASK-045`) & Definition of Done

Spezzando le false dipendenze verticali (`013 -> 012 -> 011`, `014 -> 013`, `026 -> 025`, `028 -> 027`, `032 -> 029`, `039 -> 014`, `040 -> 025/028`, `041 -> 039`), la profondita del percorso critico scende da **12 livelli** a **5 Wave (6 livelli effettivi)**, integrando tutte le 7 task precedentemente orfane (`015`, `018`, `019`, `031`, `032`, `034`, `035`) e i 5 blocchi mancanti (`010B`, `010C`, `010D`, `019B`, `035B`, `038B`).

---

### 6.1 Componenti Trasversali Riusabili (Shared Primitives — `TASK-010D`)

| Primitivo | Path Target (`src/`) | Responsabilita Unica & Contratto | Task che Deduplica |
| :--- | :--- | :--- | :--- |
| **`RbacFeatureGate`** | `src/components/guards/RbacFeatureGate.tsx` | Guard dichiarativo basato su `useTier()` + `useAuth()` (`requiredTier`, `requiredRoles`, `requireClinicalLicense`, `silo`). Gestisce fallback visivo (`LockCard` + trigger `TierUpgradeModal`) e redazione UI, **mai** usato come unico controllo di sicurezza al posto dell'RLS server-side. | `TASK-014`, `017`, `021`, `022`, `029`, `035`, `037`, `041`, `042` |
| **`UnifiedExportService`** | `src/services/export/UnifiedExportService.ts` | Facade unica per export `.xlsx` (reusing `src/logic/excel-exporter.ts` con assert `protected: false`), `.pdf` statico (`jspdf` `Blob` iOS-safe), `.docx` / `.pptx` / `.csv` (instradati a Cloud Run `Engine 5` `/api/v1/club/analysis/export-dossier` per Tier 3 o fallback locale controllato). | `TASK-020`, `021`, `028`, `036`, `037` |
| **`VideoTimelineCanvas`** | `src/components/media/VideoTimelineCanvas.tsx` + `src/hooks/useVideoFrameStepper.ts` | Player HTML5/HLS con `requestVideoFrameCallback`, proiezione coordinate normalizzate `[0..1]` su aspect ratio nativo, scrubbing filmstrip campionata (max 20 frame su canvas riciclato iOS-safe), layer `<canvas>` per goniometro 3-punti, split `VIDEO\|STICKMAN` (`clip-path: inset`), telestrator e watermark overlay UI. | `TASK-018`, `019`, `024`, `027`, `035B` |
| **`AthleteScopedStorage`** | `src/services/storage/athlete-scoped-storage.ts` | Wrapper sopra `IndexedDBService` (`TASK-003`) e `SyncQueueService` che impone chiavi prefissate `{ userId, tenantId, siloPartition, athleteId }` su ogni lettura/scrittura offline (`workout_sessions`, `study_notes`, `favorites_cache`), vieta il salvataggio in chiaro di payload `CLINICAL_GDPR_ART9` e fornisce `purgeSessionStorage()` al logout/cambio ruolo. | `TASK-011`, `014`, `015`, `016`, `020`, `021`, `023`, `031`, `033`, `034` |
| **`ClinicalRedFlagAlert`** | `src/components/common/ClinicalRedFlagAlert.tsx` | Banner/modale standardizzata di blocco/cautela clinica con mascheramento ruoli (`coach` vede solo limitazione motoria + fonte/data medico; `isClinicalStaff` vede dettaglio clinico), stato conferma medico (`DualSign` / `CLUB_DOCTOR` lock) e collegamento diretto a `TeamHealthAlertsBanner` (`TASK-010`) e `Inbox` (`TASK-015`). | `TASK-011`, `014`, `015`, `021`, `022`, `023`, `029`, `038`, `035B` |

---

### 6.2 Nuovo Grafo Dipendenze Sbloccato (Wave A -> Wave E)

> [!TIP]
> **Parallelizzazione Orizzontale:** Completata la **Wave A** (`Fase 0` + `TASK-010B/C/D`), tutte le 12 task della **Wave B** (Onboarding Tier 1/2/3 e verticali base) diventano eseguibili in parallelo da team indipendenti senza attese reciproche.

```mermaid
flowchart TD
    subgraph WA["Wave A: Stabilizzazione & Fondamenta (Bloccante)"]
        F0["Fase 0 (Azioni 0.1..0.5: Fix Test, Clinica, Shell, PWA, API)"]
        T10B["TASK-010B (Auth JWT & Role/License Prod)"]
        T10C["TASK-010C (API Gateway Adapter & SyncDrain)"]
        T10D["TASK-010D (5 Shared Primitives & useModalDialog)"]
        F0 --> T10B --> T10C --> T10D
    end

    subgraph WB["Wave B: Core Verticali Tier 1 & Onboarding Paralleli"]
        T11["TASK-011 (Onboarding Tier 1 & Movely Gate)"]
        T12["TASK-012 (Onboarding Tier 2 P.IVA & Albi)"]
        T13["TASK-013 (Onboarding Tier 3 KYB & SAML)"]
        T17["TASK-017 (Catalogo 328 & 3D/SVG Viewer T1)"]
        T20["TASK-020 (Workout Player Offline & T7 Card T1)"]
        T24["TASK-024 (Goniometro 2D & Frame Stepper T1)"]
        T30["TASK-030 (Fonti Open Access 322 T1)"]
        T33["TASK-033 (Preferiti Lineari IndexedDB T1)"]
        T36["TASK-036 (Nutrizione & Sweat Rate T1)"]
        T39["TASK-039 (Profilo Personale & Switcher 3-in-1)"]
        T40["TASK-040 (Device Manager BLE & iOS Fallback)"]
        T41["TASK-041 (Abbonamenti, Token & Store)"]
    end

    subgraph WC["Wave C: Moduli Pro / Coach (Tier 2)"]
        T14["TASK-014 (Roster max 50/Bunker, EMR & Semaforo RTP)"]
        T15["TASK-015 (Inbox, Approvazioni & Chat)"]
        T16["TASK-016 (Calendario Stagionale Multi-Tier)"]
        T18["TASK-018 (Video Uploader Pro & AI 70% Metadati)"]
        T21["TASK-021 (Periodizzazione 24w & Triage 119)"]
        T25["TASK-025 (Live Camera MediaPipe & T7 BLE)"]
        T26["TASK-026 (Universal VBT F-V & PAP/MDC)"]
        T31["TASK-031 (Sintesi Premium & Study Area)"]
        T34["TASK-034 (Preferiti Cartelle & Tag Silo 1 Pro)"]
        T35B["TASK-035B (Physio Rehab ROM, VAS & cli_01..32)"]
        T37["TASK-037 (Nutrizione Clinica, BIA & Art. 348)"]
    end

    subgraph WD["Wave D: Moduli Elite, Bunker KMS, AI & Silo 3 (Tier 3)"]
        T19["TASK-019 (Multi-Cam 4K, DRM & FEA Viewer)"]
        T19B["TASK-019B (Batch 30 Atleti, Workgroups, Telestrator)"]
        T22["TASK-022 (Microciclo MD-X 52w & Style Cloning)"]
        T23["TASK-023 (Readiness 6 Pilastri & PVT-B)"]
        T27["TASK-027 (Kinepose Cockpit & Omografia 4-Punti)"]
        T28["TASK-028 (GPS/HRV Fusion & Cold-Start Mediana)"]
        T29["TASK-029 (Baseline Bridge & Role RAG Enclave)"]
        T32["TASK-032 (CEBM/JCR, Bollettino & RAG Sync)"]
        T35["TASK-035 (Preferiti Enterprise & RLS Server)"]
        T38["TASK-038 (EA/REDs & Doping Proxy Server)"]
        T38B["TASK-038B (Silo 3 Research Hub M10 & Opt-In ETL)"]
    end

    subgraph WE["Wave E: Chatbot Unificato, PWA & Certificazione E2E"]
        T42["TASK-042 (FAB Chatbot AI 24/7 RLS-Before-LLM)"]
        T43R["TASK-043R (Audit Lazy Chunks, Deep-Link & Bundle)"]
        T44["TASK-044 (SW injectManifest & Offline Certification)"]
        T45["TASK-045 (Audit E2E Metrologia, ADR-01 & Security)"]
    end

    T10D --> T11
    T10D --> T12
    T10D --> T13
    T10D --> T17
    T10D --> T24
    T10D --> T30
    T10D --> T36
    T10D --> T39
    T10D --> T40
    T10D --> T41

    T17 --> T20
    T17 --> T33
    T20 --> T33

    T10D --> T14
    T12 --> T14
    T13 --> T14
    T14 --> T15
    T14 --> T16
    T20 --> T16
    T17 --> T18
    T14 --> T21
    T20 --> T21
    T24 --> T25
    T40 --> T25
    T10C --> T26
    T40 --> T26
    T30 --> T31
    T33 --> T34
    T14 --> T35B
    T24 --> T35B
    T36 --> T37
    T14 --> T37

    T18 --> T19
    T19 --> T19B
    T13 --> T22
    T21 --> T22
    T16 --> T22
    T14 --> T23
    T22 --> T23
    T24 --> T27
    T13 --> T28
    T14 --> T28
    T26 --> T28
    T23 --> T29
    T28 --> T29
    T31 --> T32
    T10C --> T32
    T34 --> T35
    T29 --> T35
    T22 --> T38
    T28 --> T38
    T29 --> T38
    T37 --> T38
    T13 --> T38B
    T14 --> T38B
    T28 --> T38B

    T22 --> T42
    T29 --> T42
    T32 --> T42
    T38 --> T42
    T19B --> T43R
    T35 --> T43R
    T35B --> T43R
    T38B --> T43R
    T42 --> T43R
    T43R --> T44
    T44 --> T45
```

---

### 6.3 Checklist di Collaudo e Definition of Done (DoD) per Ogni Wave

Nessuna Wave puo passare alla successiva senza il superamento integrale di **tutti** i gate nella tabella corrispondente:

| Wave | Scope Task | Check Automatici Obbligatori (CLI) | Verifica Browser Reale (Desktop `1280x800` + Mobile `390x844`) | Audit Compliance (`ADR-01`, GDPR, Metrologia, Regola 05) |
| :--- | :--- | :--- | :--- | :--- |
| **Wave A** (Fondamenta) | Fase 0 (`0.1..0.5`) + `010B`, `010C`, `010D` | `npm run typecheck` = 0; `npm run typecheck:tests` = 0; `py test_check.py` = 100% PASS (328 esercizi, lexer attivo); `npm run build` = 0; `npx depcruise src` = 0 violazioni `ADR-01`. | Landing `#cockpit` (`ControlRoomView`), `SidebarNav`/`BottomNav` attive, `#rag`/`AnalysisView`/`.xlsx` bloccati in Tier 1, switch Ruolo/Licenza funzionante, header mobile senza overlap, modali con focus trap + `Escape`, zero console error. | `useGrouping: false` attivo (`2450\u202FN`); `escapeHtml` su `pdf-exporter`; `classifyExercises` riceve `selectedConditions`; zero emoji in `src/` e `offline.html`; vere icone PNG; `simulatorEnabled = false` in build PROD. |
| **Wave B** (Tier 1 & Base) | `011`, `012`, `013`, `017`, `020`, `024`, `030`, `033`, `036`, `039`, `040`, `041` | Tutte le suite `tests/*.test.ts` esistenti + nuove suite per `011..041` PASS; `npm run build` senza errori chunk `three`/`jspdf`. | Ogni modulo navigabile via `React.lazy` in `App.tsx` con 4 stati UI (`ViewStateContainer`); fallback 2D catalogo senza crash WebGL su mobile; banner iOS Web Bluetooth su Safari; zero overlap `.bottom-nav`; touch target `>= 44x44px`. | `Codice Azienda` Movely segregato da PAR-Q+; Tier 1 con zero AI/RAG e `AddExerciseModal` bloccato; `0` annunci ads su viste cliniche/PAR-Q+; `workout_sessions` e `favorites_cache` su `AthleteScopedStorage` (no `localStorage` globale). |
| **Wave C** (Tier 2 Pro) | `014`, `015`, `016`, `018`, `021`, `025`, `026`, `031`, `034`, `035B`, `037` | Suite unitarie cliniche/VBT/PAP/BIVA/Triage PASS; `npm run typecheck` + `npm run build` + `npx depcruise src` PASS. | Test switch ruolo `sc_coach` vs `physiotherapist` vs `clinical_nutritionist`: `sc_coach` non vede diagnosi EMR ne diete grammate; calendario utilizzabile senza HTML5 DnD su touch mobile; upload/trim video senza blocco main thread. | Enforcement `MAX_ATHLETES_TIER2 = 50`; `silo1_pro` isolato da `silo2_club_bunker`; blocco `ORCID` da prescrizioni sanitarie (Art. 348 c.p.); export `.xlsx` verificato con `protected: false` (Regola 05); zero RAG vettoriale in Tier 2. |
| **Wave D** (Tier 3 Elite) | `019`, `019B`, `022`, `023`, `027`, `028`, `029`, `032`, `035`, `038`, `038B` | Test unitari edge case (`MAD=0`, `N<7`, `FFM<=0`, `EEE>EI`, omografia non calibrata -> `--`); `npm run build` + `py test_check.py` + `depcruise` PASS. | Test dual-role e `researcher`: `researcher` accede solo a `ResearchHubView` Silo 3 (`DeidentifiedResearchAthlete`); Kinepose mostra `--` prima di calibrazione 4-punti; PVT-B invalida su `visibilitychange`; 2 stream 4K/proxy fluidi con watermark UI + token HLS. | `CLINICAL_GDPR_ART9` mai scaricato ne persistito in IndexedDB da utenti non clinici (segregazione server RLS); nessuna chiamata diretta browser a `wetestyoutrust.com`; `RoleBasedRagGatekeeper` solo proxy Silo 2 KMS (`768d`/`1536d` unico). |
| **Wave E** (Chiusura & E2E) | `042`, `043R`, `044`, `045` | `npm run typecheck`, `typecheck:tests`, `npm run build`, `py test_check.py`, static audit su `dist/assets/*.js` (zero segreti/formule `ADR-01`, zero `NaN`/`undefined` DOM E2E). | FAB Chatbot posizionato sopra `BottomNav` (`bottom: calc(60px + env(safe-area-inset-bottom) + 16px)`); app avviata in modalita offline reale (SW `injectManifest` attivo) naviga tutte le viste cached senza Promise rejection. | Certificazione finale `ADR-01`, `ADR-02` (3+1 Silos), `ADR-03` (SI), GDPR Art. 9 (`RLS-Before-LLM`), Art. 348 c.p. e Regola 05 su export `.xlsx`. |

---

### Riepilogo Sequenza Esecutiva Immediata (Prossimi 3 Passi)

1. **Eseguire Azione 0.1** (`number-format.ts`, `tsx`, `test_check.py`) per ripristinare subito l'esecuzione completa `[1/17]..[17/17]` con exit code `0`.
2. **Eseguire Azioni 0.2, 0.3, 0.4 e 0.5** completando la Fase 0 prima di aprire il ramo di lavoro per `TASK-010B..010D` e `TASK-011`.
3. **Applicare Azioni 1.1, 1.2 e 1.3** aggiornando `IMPLEMENTATION_ROADMAP.md`, `08-miro-architecture-blueprint.md`, `MASTER-FLOWCHART-REGISTRY.md`, `api-contracts-spec.json` e gli schemi Prisma, sbloccando la **Wave B parallela**.
