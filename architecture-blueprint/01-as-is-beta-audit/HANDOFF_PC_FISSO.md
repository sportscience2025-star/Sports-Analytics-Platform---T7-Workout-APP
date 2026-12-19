# Handoff Rapido Portatile <-> PC Fisso

---

## SEGNALIBRO `[REVIEW-ON-DESKTOP-PC]` CHIUSO (2026-12-19) — RICONCILIAZIONE `TASK-023`

> **Stato:** Riconciliazione codice, RBAC, test e Regola 11 **completata il 2026-12-19** adottando come base autorevole il commit desktop `002840d` (`feat/rule11-ux-visual-audit`). Resta aperta una sola conferma di dominio dell'utente sulle soglie hard-stop indicate sotto.

### Decisioni di Riconciliazione Applicate (`main` `d93ad9e` vs desktop `002840d`)
- **Base adottata:** versione autorevole `002840d` per `src/services/api/readiness-client.ts`, `src/features/readiness/*` (`DecoupledSubScoresChart.tsx`, `DualTestingProtocolCard.tsx`, `LoadModulationAdvisory.tsx`, `PvtBTestModal.tsx`, `ReadinessDashboardView.tsx`, `index.ts`) e `tests/readiness-six-pillars.test.ts`.
- **Conformità Regola 11 & rimozione demo fittizia:** eliminato il bottone/submit demo da `PvtBTestModal.tsx`, rimossa anche la costante inutilizzata `PVTB_DEMO_TRIAL_VALUES_MS`, corretti refusi/apostrofi italiani nei messaggi UI e nei testi operativi, mantenuto il pannello `Riferimenti metodologici` chiuso di default.
- **Sicurezza & RBAC:** mantenuti `READINESS_BLOCKED_ROLES` (`athlete`, `researcher`), `ERR_READINESS_ROLE_DENIED`, `FeatureGate` con `blockedRoles`, `DualTestingComparison`, `ReadinessFourDomainsView`, `computeRobustZScoreWindow` e `evaluateTwoPhaseInjuryRisk`.
- **Integrazione da `main`:** recuperato in forma pulita `ReadinessClient.getTeamReadinessOverview(...)` (con tipo `TeamReadinessOverviewItem`) senza logiche mock hardcoded per nome/ID, ma derivato da `buildDefaultReadinessInputForAthlete` + `evaluateTwoPhaseInjuryRisk` con gating RBAC/Tier 3/Silo 2.
- **Test:** mantenuti entrambi i file senza duplicazioni né import rotti — `tests/readiness-six-pillars.test.ts` (suite primaria `002840d`) e `tests/readiness-suite.test.ts` (casi limite su trial vuoti/non finiti, stati di disponibilità, invalidazione `wasTabHidden`, fallback offline e `getTeamReadinessOverview`).
- **Impatto export per cablaggi (`App.tsx`, `ProgrammingView.tsx`, `src/services/api/index.ts`):** `ReadinessDashboardView` rimane invariato come export principale (e default export); rimossi i vecchi helper provvisori `buildReadinessSnapshot`, `computePvtBSessionMetrics`, `computeServerRobustZScore` e `ERR_READINESS_PVTB_INVALIDATED` (nessun consumer esterno in `src/`).

### Conferma di Dominio Richiesta all'Utente (Soglie Non Specificate nei Capitolati)
I capitolati (`15-software-3-flow-3c-team-microcycle-mdx.md`, `00-GLOSSARIO-TERMINI-TECNICI.md`, `src/types/readiness.ts`) confermano `PVTB_LAPSE_THRESHOLD_MS = 355 ms`, `PVTB_FALSE_START_THRESHOLD_MS = 100 ms`, `PVTB_MAX_VALID_RT_MS = 2000 ms`, `PVTB_STANDARD_TEST_DURATION_SEC = 180 s`, `BASELINE_ROLLING_WINDOW_DAYS = 28`, `MAD_NORMAL_CONSISTENCY_CONSTANT = 1.4826`, asimmetria `> 15%` e ACWR `> 1.50`, ma **non fissano** due scelte introdotte in `002840d` (attualmente adottate in attesa di conferma):
1. **Conteggio lapsus PVT-B per Red Flag:** `PVTB_LAPSES_RED_FLAG_COUNT = 5` (`002840d`, `hard_stop`) vs `RED_FLAG_PVT_LAPSES = 3` (`main`).
2. **Escalation a due livelli Asimmetria / ACWR:** `002840d` imposta `caution` (`high_fatigue_overload` con `medicalReviewRequired: true`) tra `15–19.9%` / `1.50–1.74` e `hard_stop` (`clinical_restriction`) solo a `>= 20%` (`ASYMMETRY_HARD_STOP_PCT`) / `>= 1.75` (`ACWR_HARD_STOP_THRESHOLD`) oppure con `>= 2` trigger; `main` e i capitolati indicano `> 15%` e `> 1.50` come soglie hard-stop dirette.

---

# Handoff Storico Portatile -> PC Fisso (2026-12-04)

> **Allineamento Git:** eseguire `git pull origin main` sul PC Fisso (`E:\Nuove App Installate\Sports-Analytics-Platform---T7-Workout-APP`).

## 1. Cosa e stato fatto (Gia su `origin/main`)
- **`8b7a0f1` (Wave 1):** `py test_check.py` ripristinato (`26/26` PASS, scanner delimitatori a stati, `328` esercizi, `tsx` in `devDependencies`, `useGrouping: 'min2'`); fix clinico `periodization.ts` (`selectedConditions` a `classifyExercises`, rimosso fallback su `allExercises`, scaling `4..52` sett., deload `-40%`); fix fisica SI (`9.80665`, Pearson `n=3`, `f0`/`L0`, `calculateRSISi`, med-ball `90°`/`Infinity`); fix XSS `pdf-exporter.ts`; arricchimento PMID/CEBM su `322` fonti.
- **`242c2f0` (Wave 2):** `GlobalNavigationShell` attiva (`ControlRoomView` su `#cockpit`), `FeatureGate` + `React.lazy`, fix `TierBadgeSwitcher` (footer dinamico + ruoli/licenza dev), `ContextSelectorDropdown`, `BleContext`/`BleStatusPill`, `VitePWA` `injectManifest` + vere icone PNG, creato confine ADR-01 `src/services/api/` + `.dependency-cruiser.json` (`TASK-010C` `[x]`).
- **`e8b0ab9` (Wave 3):** `AthleteScopedStorage` (IndexedDB per atleta), tutte le 6 viste + `PAPAnalysisView` collegate a `AthleteContext`/`TierContext`/`BleContext`/`ViewStateContainer` e `useEngineApi` (`0` violazioni `depcruise`), `useModalDialog` WAI-ARIA (`>= 44x44px`, `Escape`, focus trap) su tutte le modali, fix griglie mobile e SW `t7-workout-v129`.
- **`9a30566` (Wave 5):** `IMPLEMENTATION_ROADMAP.md` aggiornata (TOC, rimozione 9 false dipendenze DAG, aggiunte `TASK-010B/C/D`, `019B`, `035B`, `038B`, `TASK-043R` incrementale), creati `ADR-04-librerie-e-limiti-piattaforma.md` e `RECONCILIATION_PROPOSAL.md`.

## 2. Cosa si puo fare meglio (Non bloccante)
- **Mobile `390px` in `Analisi`:** aggiungere `flex-wrap` alla riga input di `src/features/analysis/ManualInputForm.tsx` e `overflow-x: auto` al wrapper di `src/features/analysis/BryanMannZonesTable.tsx`.
- **Deep-link `#rag` in Tier 1:** aprire automaticamente `TierUpgradeModal` oltre al redirect verso `#cockpit`.
- **Consolidamento parser & RAG:** sostituire il parser inline in `useVbtAnalysis.ts` con `src/parser/` e instradare upload/lista documenti RAG tramite `T7EngineAdapter`.
- **Ambiente Node (opzionale):** sul Fisso usare `Node.js >= 22` per abilitare da CLI `npm run depcheck` e la skill `modern-web-guidance`.

## 3. Cosa sistemare / approvare sul PC Fisso (Ordine Operativo)
1. **Pulizia file orfani e duplicati (Wave 4, richiede tua conferma prima di cancellare):**
   - *Stub & hook obsoleti in `src/` (11 file):* `src/components/analysis/DataAnalysisView.tsx`, `src/components/exercises/{ExerciseCard,ExerciseCatalogView,ExerciseDetailModal}.tsx`, `src/components/favorites/FavoritesView.tsx`, `src/components/rag/RAGKnowledgeView.tsx`, `src/components/sources/ScientificSourcesView.tsx`, `src/components/vbt/VBTAnalysisView.tsx`, `src/hooks/{useRAGKnowledge,useVBTAnalysis,useWorkoutWizard}.ts`.
   - *Duplicati `public/` (alta priorita):* `public/css/style.css` (mantenere `css/style.css`), `public/sw.js` (mantenere `sw.js`); opzionali in root `manifest.json`, `offline.html`, `icons/icon-*.png` (mantenendo `public/`).
   - *Test legacy pre-TS:* `38` file `tests/*.js` + `5` runner HTML che puntano alla cartella `js/` eliminata.
   *(Da tenere invece: `src/services/api/http-engine-adapter.ts`, `src/services/storage/sync-queue.ts`, `src/physics/*`, `src/parser/*`.)*
2. **Allineamento Governance & Miro (`RECONCILIATION_PROPOSAL.md`):** approvare i diff su `.agents/rules/08-miro-architecture-blueprint.md`, `MASTER-FLOWCHART-REGISTRY.md`, `api-contracts-spec.json`, Prisma Silo 1/2/3 (`VECTOR(768)` unico) e board Miro `uXjVEbo6L2o=`.
3. **Prossimo sviluppo (`IMPLEMENTATION_ROADMAP.md` Wave B):** completare `TASK-010B` (Auth/JWT) e `TASK-010D` (`UnifiedExportService`, `VideoTimelineCanvas`, `ClinicalRedFlagAlert`), poi eseguire in parallelo `TASK-011`, `012`, `013`, `017`, `020`, `024`, `030`, `033`, `036`, `039`, `040`, `041`.
