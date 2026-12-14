# Handoff Rapido Portatile <-> PC Fisso

---

## SEGNALIBRO PRIORITARIO PER PC FISSO (2026-12-14) — REVISIONE OBBLIGATORIA `TASK-023`

> **ATTENZIONE AI / SVILUPPATORE AL PROSSIMO `git pull origin main` SUL PC FISSO (`E:\Nuove App Installate\Sports-Analytics-Platform---T7-Workout-APP`):**
> **NON iniziare `TASK-024` finche questo segnalibro non e stato risolto.**

### Motivo del Segnalibro
La **`TASK-023` (Readiness Section — I 6 Pilastri Metodologici, FLOW-3C #15 Tier 3)** e stata implementata provvisoriamente dal **Portatile** il 2026-12-14 basandosi unicamente sui file presenti nel repository (`IMPLEMENTATION_ROADMAP.md`, `src/types/readiness.ts`, `15-software-3-flow-3c-team-microcycle-mdx.md`). **Le chat precedenti salvate localmente sul PC Fisso contengono indicazioni, scelte di dettaglio e specifiche integrative date dall'utente per la `TASK-023` che non erano disponibili sul Portatile.** Pertanto la implementazione corrente della `TASK-023` va considerata **provvisoria / incompleta rispetto ai vincoli delle chat del PC Fisso**.

### Checklist Obbligatoria alla Ripartenza sul PC Fisso
1. Recuperare e rileggere tutte le chat del **PC Fisso** riguardanti la **TASK-023** (Readiness, PVT-B 3 min, Dual Testing, 4 domini, Robust Z-Score MAD, Two-Phase Injury Risk, modulazione AI).
2. Confrontare puntualmente i requisiti estratti da quelle chat con quanto implementato dal Portatile nei file seguenti:
   - `src/services/api/readiness-client.ts` (e export in `src/services/api/index.ts`)
   - `src/features/readiness/PvtBTestModal.tsx`
   - `src/features/readiness/DualTestingProtocolCard.tsx`
   - `src/features/readiness/DecoupledSubScoresChart.tsx`
   - `src/features/readiness/LoadModulationAdvisory.tsx`
   - `src/features/readiness/ReadinessDashboardView.tsx`
   - `src/features/readiness/index.ts`
   - Cablaggi in `src/features/programming/ProgrammingView.tsx` e `src/App.tsx` (`#readiness`, `#pvt-b`)
   - Test unitari/SSR in `tests/readiness-suite.test.ts`
3. Applicare tutte le correzioni, integrazioni e rifiniture richieste dalle chat del PC Fisso fino al completamento al **100%** della `TASK-023`.
4. Solo dopo aver rieseguito `py test_check.py`, `npm run typecheck`, `npm run depcheck` e `npm run build`, marcare `TASK-023` come `[x]` in `IMPLEMENTATION_ROADMAP.md`, aggiornare il log e rimuovere il segnalibro.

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
