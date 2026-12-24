# T7 WORKOUT PLATFORM — MASTER IMPLEMENTATION ROADMAP
## React 18 + TypeScript Strict Core Engineering Plan

> **Documento Autoritativo di Sviluppo Software (Core T7 Workout Platform)**  
> **Repository:** `Sports-Analytics-Platform---T7-Workout-APP`  
> **Tecnologia:** React 18, TypeScript strict (`allowJs: false`, `strict: true`), Dark Cockpit Design System, Service Worker PWA  
> **Fonti Architetturali:** `architecture-blueprint/` (Capitolati 25 Flowchart ZONA 4 + Colonna 7 Nutrizione, Glossario Tecnico Vivente, Master Flowchart Registry)  
> **Specifiche UI/UX & Benchmark Biomeccanico:** `ui-research/biomechanics-video-analysis-spec.md` (Kinepose-grade kinematics & HUD tokens)  
> **Perimetro Strategico di Rilascio:** Sviluppo completo e prioritario del **Core di T7 Workout PWA** (51 Task totali: 45 originarie + 6 task infrastrutturali/funzionali di riconciliazione Wave A/C/D, con conversione di `TASK-043` in `TASK-043R`). Le Companion Apps *Movely Workplace* (FLOW-M1) e *Together Social* (FLOW-TS1/2/3) sono gestite esclusivamente come **ponti di connessione e interfacce di integrazione** (App Switcher 3-in-1, Codice Azienda onboarding, export Card Certificata T7 e Dossier Salute SSO). Il modulo *Match Analisi* è confermato come aggiornamento successivo (*Fase 2*).

---

## INDICE DELLE MACRO-SEZIONI

1. [Macro-Sezione 1: Architectural Foundation, Typing System & Storage Engine (Layer 0)](#macro-sezione-1-architectural-foundation-typing-system--storage-engine-layer-0) — `TASK-001`..`TASK-006` `[x]`
2. [Macro-Sezione 2: Global Navigation Shell & Apple-Grade UI System (Layer 1)](#macro-sezione-2-global-navigation-shell--apple-grade-ui-system-layer-1) — `TASK-007`..`TASK-009` `[x]`
3. [Macro-Sezione 3: Home Control Room, Identity & Onboarding Multi-Tier (Colonna 1 / Flow 1A, 1B, 1C + Home)](#macro-sezione-3-home-control-room-identity--onboarding-multi-tier-colonna-1--flow-1a-1b-1c--home) — `TASK-010` `[x]`, `TASK-010B` `[x]`, `TASK-010C` `[x]`, `TASK-010D` `[x]`, `TASK-011` `[x]`, `TASK-012` `[x]`, `TASK-013` `[x]`
4. [Macro-Sezione 4: Gestione Roster, Cartella Clinica & Comunicazioni Interne](#macro-sezione-4-gestione-roster-cartella-clinica--comunicazioni-interne) — `TASK-014`..`TASK-016` `[x]`
5. [Macro-Sezione 5: Catalogo Esercizi & Avatar 3D Multi-Tier (Colonna 2 / Flow 2A, 2B, 2C)](#macro-sezione-5-catalogo-esercizi--avatar-3d-multi-tier-colonna-2--flow-2a-2b-2c) — `TASK-017` `[x]`, `TASK-018` `[x]`, `TASK-019` `[x]`, `TASK-019B` `[x]`
6. [Macro-Sezione 6: Programmazione, Workout Player & Readiness (Colonna 3 / Flow 3A, 3B, 3C)](#macro-sezione-6-programmazione-workout-player--readiness-colonna-3--flow-3a-3b-3c) — `TASK-020` `[x]`, `TASK-021` `[x]`, `TASK-022` `[x]`, `TASK-023` `[x]`
7. [Macro-Sezione 7: Data Analisi, Video Biomeccanica, VBT & Telemetria (Colonna 4 / Flow 4A, 4B, 4C)](#macro-sezione-7-data-analisi-video-biomeccanica-vbt--telemetria-colonna-4--flow-4a-4b-4c) — `TASK-024`..`TASK-029` `[x]`
8. [Macro-Sezione 8: Libreria Fonti Scientifiche & AI Studio (Colonna 5 / Flow 5A, 5B, 5C)](#macro-sezione-8-libreria-fonti-scientifiche--ai-studio-colonna-5--flow-5a-5b-5c) — `TASK-030` `[x]`, `TASK-031` `[x]`, `TASK-032` `[x]`
9. [Macro-Sezione 9: Preferiti Multi-Tier (Colonna 6 / Flow 6A, 6B, 6C)](#macro-sezione-9-preferiti-multi-tier-colonna-6--flow-6a-6b-6c) — `TASK-033` `[x]`, `TASK-034` `[x]`, `TASK-035` `[x]`, `TASK-035B` `[x]`
10. [Macro-Sezione 10: Diario Nutrizione e Stile di Vita (Colonna 7 / Flow NUT-1A, 2B, 3C)](#macro-sezione-10-diario-nutrizione-e-stile-di-vita-colonna-7--flow-nut-1a-2b-3c) — `TASK-036` `[x]`, `TASK-037` `[x]`, `TASK-038` `[x]`, `TASK-038B` `[x]`
11. [Macro-Sezione 11: Profilo Personale, Hub Dispositivi, Monetizzazione & Bridges (Layer 8)](#macro-sezione-11-profilo-personale-hub-dispositivi-monetizzazione--bridges-layer-8) — `TASK-039` `[x]`, `TASK-040` `[x]`, `TASK-041` `[x]`, `TASK-042` `[x]`
12. [Macro-Sezione 12: Integration, Service Worker PWA & System Certification (Layer 9)](#macro-sezione-12-integration-service-worker-pwa--system-certification-layer-9) — `TASK-043R` `[ ]`, `TASK-044`..`TASK-045` `[ ]`

---

## MACRO-SEZIONE 1: Architectural Foundation, Typing System & Storage Engine (Layer 0)

### [x] TASK-001: Core Domain Types & SI Units Expansion
- **Descrizione:** Definizione delle interfacce TypeScript rigorose per il sistema Multi-Tier (Tier 1 Consumer, Tier 2 Pro Coach, Tier 3 Elite Club), ruoli RBAC (Utente Consumer, Preparatore P.IVA, Fisioterapista, Medico Sociale, Head S&C, Video Analyst, Ricercatore), contesto Atleta/Squadra, stato hardware telemetrico BLE, tipi del Diario Nutrizione e domini di Readiness.
- **File Target:**
  - `src/types/tier.ts` (Definizione `TierLevel = 'tier1' | 'tier2' | 'tier3'`, `UserRole`, `TierFeaturePermissions`)
  - `src/types/athlete.ts` (Interfacce `Athlete`, `Team`, `TacticalRole`, `ClinicalStatus`, `BaselineHistory`)
  - `src/types/device.ts` (`BleDeviceType`, `BleConnectionStatus`, `TelemetryFrame`)
  - `src/types/readiness.ts` (`PvtBMetrics`, `DecoupledSubScores`, `RobustZScoreWindow`, `InjuryRiskEvaluation`)
  - `src/types/nutrition.ts` (`BodyMetricsEntry`, `MealPlan`, `BiaMetrics`, `EnergyAvailabilityRecord`, `DopingBatchCheck`)
  - `src/types/index.ts` (Barrel file con export ordinato)
- **Strategia & Strumenti:** Skills: `react-ts-reverse-architect`, `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Criteri di Accettazione & Validazione:** `npm run typecheck` e `py test_check.py` 100% positivi. Zero `any`.

### [x] TASK-002: Metrological Validator & SI Guard
- **Descrizione:** Implementazione del modulo runtime di validazione dimensionale per grandezze fisiche del Sistema Internazionale: Forza ($F$ in $\text{N}$), Potenza ($P$ in $\text{W}$), Velocità ($v$ in $\text{m/s}$), Carico ($L$ in $\text{kg}$), Angoli ($^{\circ}$). Sanitizzazione automatica per prevenire `NaN`, `Infinity` o `undefined` sia nei calcoli che nel rendering UI.
- **File Target:**
  - `src/utils/metrology-guard.ts` (`validateForceN`, `validatePowerW`, `validateVelocityMps`, `validateLoadKg`, `sanitizeNumeric`)
  - `src/utils/number-format.ts` (`formatMetricWithUnit`, `formatForce`, `formatPower`, `formatVelocity`, `formatAngle`)
  - `src/utils/index.ts` (Barrel file utilities)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`. Regole: 01, 02.
- **Criteri di Accettazione & Validazione:** Unit test matematici sui casi limite (`0`, negativi, `NaN`, `Infinity`). `py test_check.py` superato.

### [x] TASK-003: Offline Storage Engine & IndexedDB Wrapper
- **Descrizione:** Creazione dell'infrastruttura IndexedDB tipizzata per il Thin Client PWA (ADR-01) con supporto a: esecuzione offline del Workout Player, salvataggio locale appunti dell'Area Studio, cache preferiti e Transaction Queue per sincronizzazione ottimistica.
- **File Target:**
  - `src/services/storage/indexeddb.ts` (`IndexedDBService` con store: `workout_sessions`, `study_notes`, `favorites_cache`, `offline_queue`)
  - `src/services/storage/sync-queue.ts` (Gestore della coda transazioni offline verso API Gateway)
  - `src/services/storage/index.ts` (Barrel file storage)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: 02.
- **Criteri di Accettazione & Validazione:** Test di lettura/scrittura asincrona, fallback in-memory, zombie recovery. `py test_check.py` superato.

### [x] TASK-004: Tier & RBAC Context Provider
- **Descrizione:** Implementazione del React Context globale per la gestione dello stato del Tier (Tier 1 Consumer, Tier 2 Pro Coach, Tier 3 Elite Club) con matrice di permessi deterministica, simulatore di switch rapido per collaudo e verifiche runtime di feature gating.
- **File Target:**
  - `src/context/TierContext.tsx` (`TierProvider`, `useTierContext`, simulatore switch Tier)
  - `src/hooks/useTier.ts` (Hook per feature gating `hasAccess(featureId)`)
  - `src/context/index.ts` (Barrel file contesti globali)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02.
- **Criteri di Accettazione & Validazione:** Switch immediato tra Tier 1, 2 e 3 con verifica flag d'accesso per ciascuna colonna. `py test_check.py` superato.

### [x] TASK-005: Global Athlete & Squad Context Provider
- **Descrizione:** Implementazione del React Context per il Selettore Permanente Globale di Contesto Atleta/Squadra (richiesto da ZONA 3 Schema 5 e ADR-01): switch atomico tra visione "Squadra Intera" (aggregata) e "Singolo Atleta" con persistenza dell'atleta selezionato e iniezione automatica in tutte le viste dell'applicazione.
- **File Target:**
  - `src/context/AthleteContext.tsx` (`AthleteProvider`, stato `selectedAthleteId`, `selectedTeamId`, `contextMode: 'team' | 'athlete'`)
  - `src/hooks/useAthleteContext.ts` (Hook consumatore per componenti e viste)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: 02.
- **Criteri di Accettazione & Validazione:** Selezione atleta a 2 click con propagazione immediata dello stato a tutte le feature. `py test_check.py` superato.

### [x] TASK-006: Hardware & BLE Telemetry Context Provider
- **Descrizione:** Implementazione del React Context per il monitoraggio dello stato di connessione con la sensoristica di campo (encoder lineari Vitruve, cardiofrequenzimetri Polar H10, wearable T7 proprietari) con simulatore stream di telemetria per testing locale.
- **File Target:**
  - `src/context/BleContext.tsx` (Stato connessione `connectedDevices`, stream `liveTelemetry`, metodi `connectDevice`, `disconnectDevice`)
  - `src/hooks/useBle.ts` (Hook per la lettura telemetria nei componenti di analisi)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`. Regole: 02.
- **Criteri di Accettazione & Validazione:** Simulatore BLE che emette pacchetti coerenti con ADR-03 (Forza in N, Potenza in W, Velocità in m/s). `py test_check.py` superato.

---

## MACRO-SEZIONE 2: Global Navigation Shell & Apple-Grade UI System (Layer 1)

### [x] TASK-007: Apple-Inspired Global Navigation Shell
- **Descrizione:** Implementazione del layout principale Dark Cockpit ispirato al design industriale Apple (ZONA 3 Schema 5, `zona3-05-global-navigation-shell.mmd`): Fixed Top Header con Selettore Permanente Atleta/Squadra a 2 click, Tier Badge Switcher interattivo, BLE Status Pill e Menu Profilo. Superfici glassmorphism (`backdrop-filter: blur(20px)`), contrasto elevato, zero emoji spontanee.
- **File Target:**
  - `src/components/layout/GlobalHeader.tsx` (Testata fissa superiore)
  - `src/components/layout/ContextSelectorDropdown.tsx` (Selettore rapido Atleta/Squadra con ricerca istantanea e indicatore status clinico)
  - `src/components/layout/TierBadgeSwitcher.tsx` (Badge colorato del Tier attivo con modalità simulatore)
  - `src/components/layout/BleStatusPill.tsx` (Pillola di stato BLE con indicatore colore verde/ambra/rosso)
  - `src/components/layout/GlobalNavigationShell.tsx` (Layout master container)
  - `src/components/layout/index.ts` (Barrel file layout)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `ui-ux-pattern-extractor`. Regole: 01, 02.
- **Criteri di Accettazione & Validazione:** Rispetto rigoroso della "Regola dei 2 click": selezione atleta/squadra in $\le 2$ tocchi. `py test_check.py` superato.

### [x] TASK-008: Adaptive Multi-Tier Navigation Bars
- **Descrizione:** Implementazione della barra laterale Desktop (Sidebar) e della barra inferiore Mobile (Bottom Nav) con visibilità adattiva dei moduli canonici in base al Tier attivo, indicatori di stato attivo, badge contatori dinamici (es. preferiti salvati, alert clinici) e blocco con CTA Upgrade per i moduli non abilitati nel Tier corrente.
- **File Target:**
  - `src/components/layout/SidebarNav.tsx` (Sidebar desktop responsive)
  - `src/components/layout/BottomNav.tsx` (Bottom tab bar mobile touch-friendly)
  - `src/components/layout/TierUpgradeModal.tsx` (Modale esplicativa per sblocco feature Tier superiore)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `client-server-ip-isolation`. Regole: 02.
- **Criteri di Accettazione & Validazione:** In Tier 1 visibili i moduli base; in Tier 2 e 3 sblocco progressivo delle funzioni avanzate. `py test_check.py` superato.

### [x] TASK-009: Standard 4-State UI Infrastructure
- **Dipendenze:** Richiede: `TASK-007`, `TASK-008`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dei componenti riutilizzabili per i 4 stati UI obbligatori da capitolato su ogni vista della piattaforma (CAPITOLATO_TECNICO Sezione 4):
  1. *Empty State:* Layout guidato con checklist interattiva (zero tabelle mute o schermate bianche);
  2. *Loading State:* Skeleton screens pulsanti hardware-accelerated con barra percentuale;
  3. *Populated State:* Container reattivo standardizzato ad alto contrasto Dark Cockpit;
  4. *Error / Fallback State:* Banner con spiegazione chiara, tasto 'Riprova' ed exponential backoff.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 4), `apple-navigation-design-system.md`, `00-GLOSSARIO-TERMINI-TECNICI.md`.
- **File Target in `src/`:**
  - `src/components/common/EmptyState.tsx` (Empty state con icona SVG lineare, titolo, spiegazione e pulsante di azione)
  - `src/components/common/LoadingSkeleton.tsx` (Scheletro grafico pulsante con shimmer gradient CSS)
  - `src/components/common/ErrorFallback.tsx` (Error boundary view con retry handler e log diagnostico)
  - `src/components/common/index.ts` (Barrel file componenti comuni)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: Regola 01 (zero emoji), Regola 02 (costanti in MAIUSCOLO).
- **Vincoli di Sicurezza & Isolamento:** Prevenzione assoluta di stringhe `"undefined"` o crash non gestiti a schermo.
- **Criteri di Accettazione & Collaudo:** Nessuna pagina dell'app priva di gestione esplicita per i 4 stati. Test suite in `tests/ui-states.test.ts`. `py test_check.py` e `npm run typecheck` verificati con 0 errori.

---

## MACRO-SEZIONE 3: Home Control Room, Identity & Onboarding Multi-Tier (Colonna 1 / Flow 1A, 1B, 1C + Home)

### [x] TASK-010: Home Dashboard & Control Room Cockpit
- **Dipendenze:** Richiede: `TASK-005`, `TASK-007`, `TASK-009`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della schermata di atterraggio principale all'apertura dell'app (Home / Control Room):
  - *Riepilogo Giornata:* Sessione di allenamento pianificata del giorno con pulsante rapido "Avvia Sessione";
  - *Ultimi Allenamenti Conclusi:* Lista delle Card Certificate T7 recenti con indicatori di volume (tonnellaggio in kg), durata e PR battuti;
  - *Widget Calendario Stagionale:* Visualizzazione microciclo corrente e prossimi test atletici o gare;
  - *Alert Prioritari di Squadra (Tier 3):* Box segnalazioni urgenti su cali Readiness, spike ACWR $>1.50$ o Red Flags nutrizionali/cliniche;
  - Regola aurea dei 2 click: accesso a qualsiasi sezione operativa entro 2 tocchi dalla dashboard.
- **Riferimenti Architetturali:** Master Flowchart (Home/Control Room), `00-MASTER-EXECUTION-PLAN.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#control-room-home-dashboard`.
- **File Target in `src/`:**
  - `src/features/home/ControlRoomView.tsx` (Vista principale Home/Control Room)
  - `src/features/home/DailyWorkoutCard.tsx` (Card sessione del giorno con quick action)
  - `src/features/home/CertifiedT7CardsHistory.tsx` (Carosello storico Card Certificate T7)
  - `src/features/home/TeamHealthAlertsBanner.tsx` (Banner allarmi prioritari salute rosa Tier 3)
  - `src/features/home/index.ts` (Barrel file modulo Home)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Rispetto dei Tier: gli alert di squadra e i dati aggregati sono visibili solo a Tier 3 e ruoli staff autorizzati.
- **Criteri di Accettazione & Collaudo:** Switch istantaneo tra visualizzazione atleta singolo e squadra. `py test_check.py` e `npm run typecheck` 100% OK.

### [x] TASK-010B: Auth, Sessione JWT & Role/License Production Layer
- **Dipendenze:** Richiede: `TASK-004`, `TASK-007` (con baseline Fase 0 completata nei commit `8b7a0f1`, `242c2f0`, `e8b0ab9`).
- **Descrizione & Obiettivo Funzionale:** Implementazione del layer di autenticazione reale e gestione sessione sicura per sostituire il simulatore di sviluppo:
  - *AuthContext & JWT Session:* Gestione ciclo di vita token (`AuthSession`, `JwtClaims`, `accessToken` con scadenza a `900 s`, silent refresh automatico e invalidazione su `401 Unauthorized`);
  - *Flussi Server-Side BFF:* Binding verso endpoint di autenticazione (`/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/club-invite`), hook per WebAuthn/OAuth (Tier 1), VIES/INI-PEC/Albi (Tier 2) e SAML 2.0/FIDO2/KYB (Tier 3);
  - *Production Hardening:* Garanzia di `DEFAULT_SIMULATOR_ENABLED = !import.meta.env.PROD` in `TierContext.tsx`, disattivazione di qualsiasi auto-elevazione di ruolo o licenza clinica in `localStorage` in build di produzione e collegamento esplicito di `onProfileClick` in `GlobalHeader.tsx` al pannello profilo/sessione.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 2 ADR-01/02, Sez. 5), `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Azione 1.3), `api-contracts-spec.json`.
- **File Target in `src/`:**
  - `src/context/AuthContext.tsx` (Provider sessione JWT, claim Tier/Role/ClinicalLicense/Tenant e logout purge)
  - `src/hooks/useAuth.ts` (Hook consumatore stato sessione autenticata e refresh)
  - `src/context/TierContext.tsx` (Derivazione read-only di `tier`, `role`, `hasClinicalLicense` dai claim JWT in produzione)
  - `src/components/layout/GlobalHeader.tsx` (Cablaggio definitivo `onProfileClick` verso `#profilo` / auth drawer)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Nessun ruolo clinico (`isClinicalStaff`, `canPrescribeNutrition`) o tier superiore puo essere elevato da `localStorage` in produzione. Al logout o cambio utente eseguire `AthleteScopedStorage.purgeSessionStorage()`.
- **Criteri di Accettazione & Collaudo:** Verifica flusso `401` refresh e blocco simulatore in build `PROD`. `py test_check.py`, `npm run typecheck` e `npm run depcheck` superati.

### [x] TASK-010C: Thin-Client API Gateway Adapter & Sync Drain Worker (ADR-01)
- **Dipendenze:** Richiede: `TASK-003`, `TASK-010B` (confine client e adapter gia completati in Fase 0 Wave 2 `242c2f0` e Wave 3 `e8b0ab9`; binding live ai JWT di `TASK-010B` al rilascio auth).
- **Descrizione & Obiettivo Funzionale:** Implementazione del confine architetturale inderogabile "Thin Client + Server Scatola Nera" (ADR-01):
  - *Contratti DTO & Gateway:* Definizione `T7EngineAdapter`, envelope `EngineApiResponse<T>` e mappatura errori normalizzata (`401`, `403`, `409`, `422`, `429`, `503`);
  - *Dual Adapter Factory (`createEngineClient`):* Selezione deterministica tra `HttpEngineAdapter` (`CLOUD_RUN_HTTP` verso `/api/v1/*` con `Bearer`, `X-Club-Tenant-ID`, `X-Silo-Partition` e `Idempotency-Key`) e `LocalSimulationAdapter` (`LOCAL_SIMULATION_DEV_ONLY` confinato a sviluppo/test);
  - *Sync Drain Worker:* Collegamento di `SyncQueueService` all'evento `online` con drenaggio idempotente a backoff esponenziale;
  - *Governance Static Analysis (`depcruise`):* Attivazione regola `no-direct-ip-engine-import` in `.dependency-cruiser.cjs` per vietare alle viste/hook UI qualsiasi import diretto da `src/physics/**`, `src/logic/risk-analyzer.ts`, `src/logic/periodization.ts` o `src/rag/**`.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 2.1 ADR-01), `api-contracts-spec.json`, `ADR-04-librerie-e-limiti-piattaforma.md`.
- **File Target in `src/`:**
  - `src/services/api/contracts.ts` (DTO Request/Response ed error codes normalizzati)
  - `src/services/api/engine-adapter.ts` (Interfaccia unificata `T7EngineAdapter`)
  - `src/services/api/http-engine-adapter.ts` (Implementazione HTTP Cloud Run con header multi-tenant e timeout)
  - `src/services/api/local-simulation-adapter.ts` (Wrapper isolato dev-only per motori locali)
  - `src/services/api/api-client.ts` (Factory `createEngineClient` e `SyncDrainWorker`)
  - `src/services/api/useEngineApi.ts` e `src/services/api/index.ts` (Hook React e barrel file ordinato)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `react-ts-reverse-architect`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** `0` violazioni rilevate da `npm run depcheck` (`depcruise`). Nessun segreto algoritmico importato direttamente da `src/features/**` o `src/components/**`.
- **Criteri di Accettazione & Collaudo:** Verificato in Wave 2 (`242c2f0`) e Wave 3 (`e8b0ab9`): `py test_check.py`, `npm run typecheck` e `npm run depcheck` (`0` violazioni) superati.

### [x] TASK-010D: Shared Cross-Cutting Primitives (Completamento UnifiedExportService, VideoTimelineCanvas, ClinicalRedFlagAlert)
- **Dipendenze:** Richiede: `TASK-004`, `TASK-008`, `TASK-009` (Nota: `FeatureGate`, `AthleteScopedStorage` e `useModalDialog` sono gia stati completati ed integrati in Fase 0 Wave 2-3, commit `242c2f0` ed `e8b0ab9`).
- **Descrizione & Obiettivo Funzionale:** Completamento dei componenti trasversali riusabili per azzerare duplicazioni tra `TASK-011`..`TASK-042`:
  - *Gia Completati in Fase 0:* `FeatureGate` (`src/components/common/FeatureGate.tsx`), `AthleteScopedStorage` (`src/services/storage/athlete-scoped-storage.ts`, con `purgeSessionStorage`) e `useModalDialog` (`src/hooks/useModalDialog.ts` WAI-ARIA focus trap);
  - *UnifiedExportService (Da completare):* Facade unica per export `.xlsx` (riuso `src/logic/excel-exporter.ts` con assert programmatico `protected: false`), `.pdf` statico (`jspdf` Blob iOS-safe al posto di `window.open`/`document.write`), `.docx`/`.pptx`/`.csv` instradati a Cloud Run `Engine 5`;
  - *VideoTimelineCanvas (Da completare):* Player HTML5/HLS con `requestVideoFrameCallback`, proiezione coordinate normalizzate `[0..1]`, filmstrip campionata iOS-safe (max 20 frame su canvas riciclato) e layer `<canvas>` per goniometro, split `VIDEO|STICKMAN` e telestrator;
  - *ClinicalRedFlagAlert (Da completare):* Banner/modale standardizzata di cautela/blocco clinico con mascheramento ruoli GDPR Art. 9 (`coach` vede limitazioni motorie, `isClinicalStaff` vede dettaglio clinico) e collegamento a `TeamHealthAlertsBanner` (`TASK-010`) e `Inbox` (`TASK-015`).
- **Riferimenti Architetturali:** `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Sez. 6.1), `ADR-04-librerie-e-limiti-piattaforma.md`.
- **File Target in `src/`:**
  - `src/components/common/FeatureGate.tsx` (Gia completato in Wave 2 `242c2f0`)
  - `src/services/storage/athlete-scoped-storage.ts` (Gia completato in Wave 3 `e8b0ab9`)
  - `src/hooks/useModalDialog.ts` (Gia completato in Wave 3 `e8b0ab9`)
  - `src/services/export/UnifiedExportService.ts` (Facade unica export multi-formato)
  - `src/components/media/VideoTimelineCanvas.tsx` e `src/hooks/useVideoFrameStepper.ts` (Player e stepper frame-accurate)
  - `src/components/common/ClinicalRedFlagAlert.tsx` (Componente condiviso red flag cliniche)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `client-server-ip-isolation`, `sports-science-biometrics-guard`. Regole: 01, 02, 05.
- **Vincoli di Sicurezza & Isolamento:** Nessun payload `CLINICAL_GDPR_ART9` salvato in chiaro in `AthleteScopedStorage`; export `.xlsx` garantito 100% sbloccato (`protected: false`).
- **Criteri di Accettazione & Collaudo:** Unit test sui 3 nuovi primitivi condivisi e verifica iOS-safe Blob/rVFC. `py test_check.py` e `npm run typecheck` superati.

### [x] TASK-011: Consumer Onboarding, Codice Azienda & Anamnesi Base (FLOW-1A #01 - Tier 1)
- **Dipendenze:** Richiede: `TASK-004`, `TASK-009`, `TASK-010B`, `TASK-010C`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del flusso di benvenuto per atleti amatoriali:
  - Bivio `AUTH_FORK` (Login 1-tap WebAuthn/OAuth vs Registrazione) con Age Gate obbligatorio (`>= 18` anni);
  - Bivio di registrazione standard vs inserimento **Codice Azienda** (bridge verso Movely `movely_organizations` con setting atterraggio guidato in Fase 1 e **zero invio di payload clinici/PAR-Q+ al tenant HR Movely**);
  - Questionario PAR-Q+ guidato a 7 domande: eventuali risposte positive attivano la modalita protetta **`MEDICAL_CAUTION`** (`cautionMode: true`, `Low-Impact Shield`, esclusione `AXIAL_HIGH_LOAD`, alert prioritario di consulto medico) **senza blocco rigido dell'account**;
  - Raccolta anamnestica di base, parametri antropometrici per calcolo BMR server-side (`SRV_BMR_CALC`) e mappatura dolori articolari pregressi;
  - Firma della manleva digitale (*Clickwrap Liability Waiver*) con consensi granulari distinti (GDPR Art. 6, GDPR Art. 9, `optInResearchWarehouse` Silo 3) e salvataggio su Silo 1 Consumer PostgreSQL.
- **Riferimenti Architetturali:** `01-software-1-flow-1a-consumer-onboarding.md`, `MASTER-FLOWCHART-REGISTRY.md` (#01), `00-GLOSSARIO-TERMINI-TECNICI.md#codice-azienda-onboarding-movely-bridge`.
- **File Target in `src/`:**
  - `src/features/onboarding/ConsumerOnboardingModal.tsx` (Wizard a step con `useModalDialog` e progress bar)
  - `src/features/onboarding/CompanyCodeStep.tsx` (Validatore codice azienda isolato per bridge welfare Movely)
  - `src/features/onboarding/ParqQuestionnaireForm.tsx` (Form PAR-Q+ con attivazione `MEDICAL_CAUTION` e `ClinicalRedFlagAlert`)
  - `src/features/onboarding/ClickwrapWaiverSection.tsx` (Sezione legale con consensi granulari GDPR Art. 6/9 e timestamp)
  - `src/features/onboarding/useConsumerOnboarding.ts` (Hook di stato, chiamate `apiClient` e persistenza `AthleteScopedStorage`)
  - `src/features/onboarding/index.ts` (Barrel file onboarding)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** PAR-Q+ positivo attiva `MEDICAL_CAUTION` (non hard-block account); il tenant HR Movely (`Codice Azienda`) riceve zero dati clinici o PAR-Q+ (segregazione GDPR Art. 9). Salvataggio esclusivo su `silo1_consumer`. Cablaggio immediato rotta lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Validazione Age Gate `>= 18`, `MEDICAL_CAUTION`, segregazione Movely e codice azienda. `py test_check.py` e `npm run typecheck` superati.

### [x] TASK-012: Pro Coach Onboarding, ATECO & Setup Fiscale Anti-Frode (FLOW-1B #07 - Tier 2)
- **Dipendenze:** Richiede: `TASK-004`, `TASK-010B`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del flusso onboarding autonomo per professionisti P.IVA (senza dipendenza da onboarding B2C `TASK-011`):
  - Verifica fiscale anti-frode server-side via `apiClient` (BFF): Partita IVA italiana/VIES, Codice ATECO sportivo (es. 85.51.00) o sanitario/riabilitativo (es. 86.90.29), `INI-PEC Two-Way OTP`, `Stripe Identity 3D` / `Stripe Connect IBAN` e polizza RC (con stato intermedio `PRO_SANDBOX`);
  - Verifica Albi Professionali sanitari distinti: **`FNOMCEO`** (Medici), **`FNOFI`** (Fisioterapisti), **`TSRM-PSTRP`** (Dietisti e professioni sanitarie tecniche), **`FNOB`** (Biologi Nutrizionisti, in sostituzione dell'obsoleto ONB);
  - **Confinamento `ORCID ID`:** l'autenticazione ORCID OAuth e riservata esclusivamente alla ricerca scientifica/accademica non clinica e **non abilita** ad atti sanitari ne sostituisce P.IVA/Albi (Art. 348 c.p.);
  - Setup contrattualistica digitale coach-atleta e applicazione del tetto massimo di 50 atleti gestiti (`MAX_ATHLETES_TIER2 = 50` importato da `src/types/tier.ts`) su **`silo1_pro`**.
- **Riferimenti Architetturali:** `07-software-2-flow-1b-pro-onboarding.md`, `MASTER-FLOWCHART-REGISTRY.md` (#07), `00-GLOSSARIO-TERMINI-TECNICI.md`.
- **File Target in `src/`:**
  - `src/features/onboarding/ProOnboardingModal.tsx` (Wizard onboarding professionale a step con `useModalDialog`)
  - `src/features/onboarding/FiscalVerificationForm.tsx` (Form P.IVA/VIES, ATECO, INI-PEC, Albi FNOMCEO/FNOFI/FNOB/TSRM-PSTRP e ORCID solo accademico)
  - `src/features/onboarding/CoachAthleteContractSetup.tsx` (Template contrattuale per assegnazione assistiti entro cap 50)
  - `src/features/onboarding/useProOnboarding.ts` (Hook BFF verso `apiClient` e salvataggio su `silo1_pro`)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`. Regole: 01, 02 (riuso costante `MAX_ATHLETES_TIER2 = 50` da `src/types/tier.ts`).
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo1_pro` (PostgreSQL isolato). Verifiche VIES/PEC/Albi/Stripe eseguite esclusivamente lato server BFF. Rispetto rigoroso Art. 348 c.p. Cablaggio immediato rotta lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Validazione Albi `FNOMCEO`/`FNOFI`/`FNOB`/`TSRM-PSTRP`, blocco abilitazione clinica su `ORCID ID`, enforcement `MAX_ATHLETES_TIER2 = 50`. `py test_check.py` e `npm run typecheck` verificati.

### [x] TASK-013: Enterprise Bunker Onboarding, SAML/KMS & Censimento Organico RBAC (FLOW-1C #13 - Tier 3)
- **Dipendenze:** Richiede: `TASK-004`, `TASK-010B`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'onboarding Enterprise per club sportivi professionistici, federazioni e centri di ricerca (autonomo rispetto a `TASK-012`, poiche il KYB societario sostituisce la P.IVA individuale):
  - Verifica iniziale KYB societaria (`POST /api/v1/enterprise/kyb-verify`: REA, UBO, visura camerale) e inizializzazione della partizione isolata su **Silo 2 Bunker KMS** (`silo2_club_bunker`) con cifratura dedicata a riposo e audit WORM server-side;
  - Integrazione server-side tramite `TASK-010B` per federazione identita SAML 2.0 / Okta e WebAuthn/FIDO2 (eventuale anteprima locale in dev marcata esplicitamente `SIMULATED_LOCAL_PREVIEW`);
  - **Censimento Organico RBAC:** registrazione massiva (import CSV/XLSX via `exceljs` + `src/parser/*`) dell'organigramma del club (`HEAD_COACH`, `STRENGTH_CONDITIONING_HEAD`, `CLUB_DOCTOR`, `CLUB_PHYSIOTHERAPIST`, `TACTICAL_MATCH_ANALYST`, `DATA_SCIENTIST`, `NUTRITIONIST`, `ADMIN`, Rosa Giocatori con flag consenso `optInResearchWarehouse`);
  - Matrice granulare dei permessi con segregazione ermetica dei dati sanitari (EMR visibile solo allo staff sanitario autorizzato).
- **Riferimenti Architetturali:** `13-software-3-flow-1c-bunker-onboarding-kms.md`, `MASTER-FLOWCHART-REGISTRY.md` (#13), `00-GLOSSARIO-TERMINI-TECNICI.md#censimento-organico-rbac`.
- **File Target in `src/`:**
  - `src/features/onboarding/EnterpriseOnboardingModal.tsx` (Wizard onboarding club con step KYB e `useModalDialog`)
  - `src/features/onboarding/RosterCensusImportTable.tsx` (Tabella censimento massivo atleti/staff e flag `optInResearchWarehouse`)
  - `src/features/onboarding/MultiStaffRbacMatrix.tsx` (Configuratore matrice permessi RBAC multi-ruolo)
  - `src/features/onboarding/BunkerSecurityAuditView.tsx` (Pannello stato crittografia KMS, log accessi WORM e conformita)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `react-ts-reverse-architect`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Isolamento `silo2_club_bunker`. Nessun accesso a referti sanitari per preparatori o dirigenti privi di ruolo medico. SAML/FIDO2/KMS/mTLS gestiti esclusivamente lato server (`ADR-04`). Cablaggio immediato rotta lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica KYB step, import censimento con `optInResearchWarehouse` e segregazione permessi staff. `py test_check.py` e `npm run typecheck` superati.

---

## MACRO-SEZIONE 4: Gestione Roster, Cartella Clinica & Comunicazioni Interne

### [x] TASK-014: Roster Management, Cartella Clinica EMR & Semaforo RTP
- **Dipendenze:** Richiede: `TASK-005`, `TASK-010B`, `TASK-010C` (accessibile sia a **Tier 2 Pro** fino a `MAX_ATHLETES_TIER2 = 50` su `silo1_pro` sia a **Tier 3 Bunker** su `silo2_club_bunker`, senza blocco su `TASK-013`).
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'archivio centrale della rosa per coach e staff (separando rigorosamente viste amministrative/contrattuali da viste cliniche):
  - *Gestione Roster:* Elenco atleti con filtri per ruolo tattico, gruppo di lavoro (Tier 3) o cap 50 assistiti (Tier 2), integrato con `useAthleteContext()` (`AthletePublicRosterSummary`);
  - *Cartella Clinica EMR & Registro Infortuni (`MedicalRecordRestricted`):* Proiezione API dedicata e isolata lato server per medici (`FNOMCEO`), fisioterapisti (`FNOFI`) e nutrizionisti clinici/dietisti (`FNOB`/`TSRM-PSTRP`), con registrazione lesioni, data evento, diagnosi e terapie;
  - *Semaforo RTP (Disponibilità Clinico-Sportiva):* Mapping deterministico dei 4 stati di `AthleticAvailabilityStatus` (`src/types/athlete.ts`) ai 3 colori semaforo: `fit` -> **Verde** (Disponibile), `caution` / `rehab` -> **Giallo** (Lavoro differenziato / limitazioni ROM), `injured` -> **Rosso** (Non disponibile);
  - *Triage & Blocco Carichi Ad Alto Impatto:* Delega deterministica a `risk-analyzer` (`src/logic/risk-analyzer.ts`) tramite **`apiClient`** (`POST /api/v1/clinical/triage-impact` — **nessun `ImpactCalculator` client-side** conforme ad `ADR-01` e `depcruise`).
- **Riferimenti Architetturali:** Master Flowchart (Gestione Roster & Cartella Atleta), `00-GLOSSARIO-TERMINI-TECNICI.md#semaforo-rtp-disponibilita-clinico-sportiva`, `src/types/athlete.ts`, `src/services/api/contracts.ts`.
- **File Target in `src/`:**
  - `src/features/roster/RosterListView.tsx` (Vista master rosa con `FeatureGate`, `ViewStateContainer` e separazione vista contrattuale vs clinica)
  - `src/features/roster/AthleteMedicalRecordDrawer.tsx` (Drawer EMR riservato esclusivamente a `isClinicalStaff(role)`)
  - `src/features/roster/InjuryRegisterTable.tsx` (Registro infortuni e storico lesioni per atleta via `apiClient`)
  - `src/features/roster/RtpStatusTrafficLight.tsx` (Semaforo RTP a 3 colori mappato dai 4 `AthleticAvailabilityStatus`)
  - `src/features/roster/index.ts` (Barrel file modulo roster)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Rispetto GDPR Art. 9 e Art. 348 c.p.: i referti EMR non transitano mai verso coach o utenti non clinici (proiezione API separata server-side + RLS); nessuna formula client-side (`risk-analyzer` solo dietro `apiClient`). Cablaggio immediato rotta `#roster` lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica mapping 4 stati -> 3 colori, cap 50 in Tier 2, segregazione EMR e `0` violazioni `depcruise`. `py test_check.py` e `npm run typecheck` superati.

### [x] TASK-015: Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata Staff/Atleta
- **Dipendenze:** Richiede: `TASK-004`, `TASK-014`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dei canali di comunicazione interna protetta e approvazione:
  - *Centro Notifiche e Approvazioni (Inbox):* Pannello notifiche per coach e medici con badge reattivo: arrivo nuovi video da revisionare, notifiche test PVT completati, anomalie HRV e allarmi Red Flags;
  - *Workflow Human-in-the-Loop:* Richieste di approvazione per la pubblicazione di esercizi in Secret Vault di club (doppia firma Medico + Coach) e convalida progressione Return to Play;
  - *Chat Privata Cifrata (TLS + KMS + Audit WORM):* Canale di messaggistica bidirezionale 1:1 tra coach e singolo atleta (Tier 2/3) e chat di gruppo riservata allo staff tecnico-sanitario (Tier 3) con cifratura TLS-in-transit + KMS-at-rest e log audit WORM server-side, isolata da feed social.
- **Riferimenti Architetturali:** Master Flowchart (Inbox & Chat Privata), `00-GLOSSARIO-TERMINI-TECNICI.md#centro-notifiche-e-approvazioni-inbox`.
- **File Target in `src/`:**
  - `src/features/communications/InboxApprovalsPanel.tsx` (Drawer notifiche e approvazioni Human-in-the-Loop con contratti `NotificationItem` / `ApprovalRequest`)
  - `src/features/communications/DualSignApprovalCard.tsx` (Componente firma digitale congiunta server-side su 2 account distinti Medico + S&C)
  - `src/features/communications/PrivateStaffChatView.tsx` (Interfaccia messaggistica sicura 1:1 e di gruppo con fallback polling/in-app su iOS non standalone)
  - `src/features/communications/useCommunications.ts` (Hook gestione messaggi e notifiche con accodamento `SyncQueueService`)
  - `src/features/communications/index.ts` (Barrel file comunicazioni)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Isolamento assoluto dei messaggi sanitari dai canali social. Divieto di canali di gruppo in Tier 2 (solo 1:1). Cablaggio immediato rotta `#comunicazioni` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Notifiche reattive con contatore badge unificato; doppia firma server-side funzionante. `py test_check.py` superato.

### [x] TASK-016: Calendario & Pianificazione Stagionale
- **Dipendenze:** Richiede: `TASK-010`, `TASK-014`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del modulo temporale che trasforma microcicli e macrocicli in date reali (riuso tipi condivisi `MicrocycleDaySlot` / `DailyWorkoutPlan` e fuso orario esplicito `Europe/Rome` / `UTC`):
  - Vista mensile, settimanale e giornaliera (Daily Agenda) per Tier 1/2/3;
  - Pianificazione per Team d'Élite: collocazione delle partite ufficiali (Match Day), sedute di scarico (MD-1, MD+1), allenamenti ad alta intensità (MD-3, MD-4) e finestre per test atletici (PVT, VBT, saliva/lattato);
  - Gestione appuntamenti per professionisti P.IVA (Tier 2): calendario prenotazioni clienti 1:1 con prevenzione collisioni slot e privacy cross-cliente;
  - Sincronizzazione con il Daily Workout della Control Room (`TASK-010`) e `STORE_WORKOUT_SESSIONS`.
- **Riferimenti Architetturali:** Master Flowchart (Calendario e Pianificazione Stagionale), `zona3-06-ui-wireflow.mmd`.
- **File Target in `src/`:**
  - `src/features/calendar/SeasonCalendarView.tsx` (Vista master calendario con switch Mese/Settimana/Giorno)
  - `src/features/calendar/MatchDayEventBadge.tsx` (Badge evento categorizzato: Match, Allenamento, Test, Riposo)
  - `src/features/calendar/ScheduleSessionModal.tsx` (Modale `useModalDialog` per pianificazione e riallocazione accessibile senza HTML5 `draggable`)
  - `src/features/calendar/useSeasonSchedule.ts` (Hook gestione eventi temporali con persistenza `AthleteScopedStorage`)
  - `src/features/calendar/index.ts` (Barrel file calendario)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Il calendario della squadra è visibile solo a membri autorizzati dello staff Tier 3; in Tier 2 isolamento slot tra clienti. Cablaggio immediato rotta `#calendario` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Navigazione fluida tra date, riallocazione oraria accessibile touch/tastiera (senza HTML5 DnD nativo). `py test_check.py` superato.

---

## MACRO-SEZIONE 5: Catalogo Esercizi & Avatar 3D Multi-Tier (Colonna 2 / Flow 2A, 2B, 2C)

### [x] TASK-017: Certified 3D Exercise Viewer & Biomechanics HUD (FLOW-2A #02 - Tier 1)
- **Dipendenze:** Richiede: `TASK-002`, `TASK-009`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Estensione e consolidamento del catalogo certificato a **328 esercizi** (296 base + 32 protocolli clinici ginocchio `cli_01..cli_32` normalizzati con attrezzatura `'Corpo Libero'`), accessibili come schede riabilitative standard:
  - Visualizzatore 3D Three.js con supporto compressione Draco GLB self-hosted (`public/draco/`) orbitabile a 360° (OrbitControls), con `dispose()` WebGL rigoroso su unmount (cap max 8 contesti iOS Safari) e fallback anatomico SVG 2D multi-vista (`ADR-04`);
  - Evidenziazione colorimetrica fasce muscolari (Muscular Heatmap HUD: target primario, sinergici, stabilizzatori);
  - Sezione schede tecniche "Why & Fix" con spiegazioni posturali ed errori comuni da evitare, estendendo `ExerciseBiomechanicsModal.tsx` (nessuna creazione del duplicato `ExerciseDetailModal.tsx`);
  - Ricerca multi-distretto per singolo muscolo, distretto, categoria e attrezzatura con debounce `250 ms`;
  - Vincolo read-only: **zero video upload** e `AddExerciseModal` bloccato/nascosto via `FeatureGate` in questa fascia.
- **Riferimenti Architetturali:** `02-software-1-flow-2a-personal-cockpit.md`, `MASTER-FLOWCHART-REGISTRY.md` (#02), `ui-research/biomechanics-video-analysis-spec.md`, `ADR-04-librerie-e-limiti-piattaforma.md`.
- **File Target in `src/`:**
  - `src/features/catalog/Exercise3DViewer.tsx` (Canvas WebGL Three.js con `dispose()` garantito e fallback SVG 2D)
  - `src/features/catalog/MuscularHeatmapHUD.tsx` (Visualizzatore grafico 2D/3D fasce muscolari con legenda anatomica)
  - `src/features/catalog/WhyAndFixSection.tsx` (Pannello spiegazione tecnica con cues biomeccanici)
  - `src/features/catalog/ExerciseBiomechanicsModal.tsx` (Estensione modale dettaglio esistente con tab 3D integrato e `useModalDialog`)
  - `src/hooks/useExerciseCatalog.ts` (Estensione hook per caricamento asincrono modelli e tutti i 328 esercizi)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Graceful degradation su dispositivi non WebGL. Zero `.glb` in precache SW (solo runtime LRU cache). Nessun caricamento video o esercizio custom in Tier 1.
- **Criteri di Accettazione & Collaudo:** Tutti i 328 esercizi (`296 + 32 cli_01..32`) visualizzabili con dettagli anatomici e `AddExerciseModal` bloccato in Tier 1. `py test_check.py` e `npm run typecheck` verificati con 0 errori.

### [x] TASK-018: Pro Custom Video Uploader, Trimmer & AI Coach Biomechanics (FLOW-2B #08 - Tier 2)
- **Dipendenze:** Richiede: `TASK-012`, `TASK-017`, `TASK-010C`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del caricamento di video personalizzati per professionisti:
  - Risoluzione massima 1080p Full HD (30/60fps `ideal`, mai `exact: 60`) con trimming/downscaling via `mp4-muxer`/`mp4box.js` per clip brevi `< 100 MB` o transcoding Cloud Run FFmpeg fallback (`ADR-04`), supportando `.mp4`, `.mov`, `.webm`;
  - Editor video integrato basato su `VideoTimelineCanvas` (`TASK-010D`): timeline con trimming millimetrico (`startMs`, `endMs`) e controllo velocità playback variabile (0.25x..2.0x) tramite `requestVideoFrameCallback`;
  - Form compilazione manuale punti di forza e debolezza con **AI Coach 70% server-side con grounding deterministico sui metadati dei 322 paper (NO RAG vettoriale in Tier 2)** e modale Diff;
  - Scheda esercizio con toggle istantaneo *"Video 1080p Reale vs Modello 3D"* (mediante `baseExerciseId?` opzionale, riusando `AddExerciseModal.tsx`);
  - **Vincolo rigoroso di condivisione 1:1:** salvataggio su Silo 1 Pro (`silo1_pro`) e assegnazione a singolo allievo (blocco broadcast multi-atleta e consenso GDPR Art. 9).
- **Riferimenti Architetturali:** `08-software-2-flow-2b-coach-hub.md`, `MASTER-FLOWCHART-REGISTRY.md` (#08), `ui-research/biomechanics-video-analysis-spec.md`, `ADR-04-librerie-e-limiti-piattaforma.md`.
- **File Target in `src/`:**
  - `src/features/catalog/ProVideoUploader.tsx` (Estensione flusso upload su `AddExerciseModal.tsx` con validatore MP4/MOV/WebM e risoluzione)
  - `src/features/catalog/VideoEditorTrimmer.tsx` (Player basato su `VideoTimelineCanvas` con filmstrip scrubber e controlli velocità)
  - `src/features/catalog/AiCoachRationaleCard.tsx` (Generatore note AI 70% via `apiClient` ancorate deterministicamente ai metadati, zero RAG vettoriale)
  - `src/features/catalog/OneToOneShareModal.tsx` (Selettore cliente vincolato a 1 singolo atleta con `useModalDialog` e warning Tier 3)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02 (costante `MAX_PRO_VIDEO_RES = '1080p'`).
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo1_pro`. Blocco gateway `403` se destinatari `> 1`. Nessun RAG vettoriale in Tier 2. Cablaggio immediato rotta/drawer lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Trimming frame-accurate su `VideoTimelineCanvas`; divieto di condivisione contemporanea multipla e assenza chiamate RAG vettoriali. `py test_check.py` superato.

### [x] TASK-019: Elite Multi-Camera 4K & FEA Muscle Stress Suite (FLOW-2C #14 - Tier 3)
- **Dipendenze:** Richiede: `TASK-013`, `TASK-018`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della suite video d'élite per club professionistici:
  - Sincronizzazione multi-camera fino a 4K Ultra HD (`hls.js` desktop, max 2 stream simultanei su mobile/tablet con fallback proxy 1080p e offset temporali via `requestVideoFrameCallback`, `ADR-04`);
  - Watermarking forense server-side/HLS-DRM anti-leak con ID utente, ID club e timestamp (con `DynamicWatermarkOverlay` canvas come solo deterrente UI complementare);
  - **Viewer 3D dello stress muscolare (FEA):** viewer passivo Three.js di mappe colorimetriche pre-calcolate dal solver server-side (supportando sia Newton `N` sia `MPa`, nessun solver FEA nel client `ADR-01` / `ADR-04`);
  - Flusso a **doppia firma digitale congiunta Medico Sociale + Head S&C** (`DualSignApprovalWorkflow` server-side FIDO2 su due account distinti) prima della pubblicazione nella Secret Vault del club su Silo 2 Bunker KMS.
- **Riferimenti Architetturali:** `14-software-3-flow-2c-multi-staff-cockpit.md`, `MASTER-FLOWCHART-REGISTRY.md` (#14), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#fea-analisi-stress-fibre-muscolari-3d`.
- **File Target in `src/`:**
  - `src/features/catalog/MultiCamera4KPlayer.tsx` (Griglia max 2 stream sincronizzati via `requestVideoFrameCallback` e `hls.js`)
  - `src/features/catalog/DynamicWatermarkOverlay.tsx` (Deterrente UI canvas complementare a HLS forensic watermark / DRM)
  - `src/features/catalog/FeaStressVisualizer3D.tsx` (Viewer 3D passivo di heatmap tensione fibre muscolari pre-calcolate server-side in N / MPa)
  - `src/features/catalog/DualSignApprovalWorkflow.tsx` (Workflow e modale per doppia firma congiunta Medico + Coach)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Isolamento `silo2_club_bunker`. Nessun solver FEA client-side. Esercizio sbloccato solo con entrambe le firme apposte lato server. Cablaggio immediato rotta lazy in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica sincronizzazione 2-stream, viewer FEA su payload server e doppia firma. `py test_check.py` superato.

### [x] TASK-019B: Club Workgroups, Batch Multi-Upload & Vector Telestrator (FLOW-2C #14)
- **Dipendenze:** Richiede: `TASK-019`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Completamento delle funzionalita collaborative avanzate di Colonna 2 Tier 3 prescritte da `FLOW-2C #14` e assenti dai file target originali di `TASK-019`:
  - *Club Workgroups Manager:* Gestione gruppi di lavoro dedicati per reparto/ruolo con condivisione controllata di esercizi, correzioni e note tecniche;
  - *Batch Multi-Athlete Uploader:* Caricamento multiplo simultaneo dello stesso esercizio fino a 30 atleti con attribuzione di correzioni AI individualizzate server-side e coda asincrona resiliente;
  - *Vector Telestrator Overlay:* Strumenti vettoriali non distruttivi (linee, frecce, angoli, zone focus) ancorati a timestamp su `VideoTimelineCanvas` (`TASK-010D`), salvati come JSON separato dai fotogrammi video su `silo2_club_bunker`.
- **Riferimenti Architetturali:** `14-software-3-flow-2c-multi-staff-cockpit.md`, `MASTER-FLOWCHART-REGISTRY.md` (#14), `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Azione 1.3).
- **File Target in `src/`:**
  - `src/features/catalog/ClubWorkgroupsManager.tsx` (Gestore gruppi di lavoro club Tier 3)
  - `src/features/catalog/BatchMultiAthleteUploader.tsx` (Uploader batch max 30 atleti con stato per-atleta)
  - `src/features/catalog/VectorTelestratorOverlay.tsx` (Layer telestrator vettoriale su `VideoTimelineCanvas`)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02 (costante `MAX_BATCH_ATHLETES_UPLOAD = 30`).
- **Vincoli di Sicurezza & Isolamento:** Esclusiva Tier 3 (`silo2_club_bunker`). Rispetto RLS e consenso GDPR Art. 9 per ogni clip atleta. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Batch upload fino a 30 atleti con tracking individuale; serializzazione JSON annotazioni telestrator. `py test_check.py` e `npm run typecheck` superati.

---

## MACRO-SEZIONE 6: Programmazione, Workout Player & Readiness (Colonna 3 / Flow 3A, 3B, 3C)

### [x] TASK-020: Base Workout Player, PR Live Tracking & Card Certificata T7 (FLOW-3A #03 - Tier 1)
- **Dipendenze:** Richiede: `TASK-003`, `TASK-017`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della programmazione base per atleti amatoriali:
  - Archivio schede pre-confezionate standardizzate per sport e obiettivo (`PrebuiltProgramsCatalog`) + modalita *Workout Libero*, consultabili offline in-app con **testi razionali didattici statici pre-redatti nei preset JSON (Zero AI / Zero RAG in Tier 1)** ed esportabili in PDF statico non modificabile via `UnifiedExportService` (`jspdf`);
  - **Workout Player Offline ("Avvia Sessione"):** timer di recupero audio/visivo resiliente a schermo bloccato iOS (Web Worker + diff `targetEndEpochMs - Date.now()`), spunta serie, inserimento carichi reali (`kg`) e `reps` / durata isometrica (`'30s'`) salvate su `AthleteScopedStorage`;
  - **PR (Personal Record) Live Tracking:** rilevamento automatico in background dei carichi record battuti e calcolo del tonnellaggio totale sollevato (con gestione esercizi a corpo libero e a tempo senza `NaN`);
  - **Card Certificata T7 (Bridge verso Together Social):** generazione a fine sessione riutilizzando `buildShareableT7Summary` (`CertifiedT7CardsHistory`), con bivio di salvataggio privato nello storico o export social con allowlist anti-leak.
- **Riferimenti Architetturali:** `03-software-1-flow-3a-workout-player.md`, `MASTER-FLOWCHART-REGISTRY.md` (#03), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#card-certificata-t7-post-workout-sharing`.
- **File Target in `src/`:**
  - `src/features/programming/PrebuiltProgramsCatalog.tsx` (Catalogo schede pre-confezionate con razionali statici offline e filtri)
  - `src/features/programming/WorkoutPlayerView.tsx` (Interfaccia player a schermo intero offline-first)
  - `src/features/programming/WorkoutRestTimer.tsx` (Cronometro recuperi epoch-based / Web Worker e sblocco Web Audio su gesto)
  - `src/features/programming/PersonalRecordDetector.ts` (Motore di tracciamento PR e tonnellaggio con guardia isometrici/corpo libero)
  - `src/features/programming/CertifiedT7CardModal.tsx` (Modale con `useModalDialog` e `buildShareableT7Summary` verso Together)
  - `src/features/programming/ReadOnlyPdfExport.ts` (Adapter verso `UnifiedExportService` / `jspdf` Blob iOS-safe)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Funzionamento offline garantito su `AthleteScopedStorage`. **Zero chiamate AI, zero RAG e zero connessione a Data Analisi** in Tier 1. Cablaggio immediato in `ProgrammingView.tsx` / `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Calcolo corretto del tonnellaggio (inclusi isometrici); zero AI calls; generazione Card T7 con dati certificati. `py test_check.py` superato.

### [x] TASK-021: Anamnestic 6-Month Periodization & Triage 119 (FLOW-3B #09 - Tier 2)
- **Dipendenze:** Richiede: `TASK-012`, `TASK-020`, `TASK-010C`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del generatore anamnestico di macrocicli per professionisti:
  - Acquisizione questionario anamnestico completo (storia clinica, caratteristiche atleta, infortuni pregressi) con **RBAC `isClinicalStaff(role)`**: distinzione legale tra professionisti sanitari abilitati (`physiotherapist`, `team_doctor`, `sports_doctor`) e preparatori/PT non sanitari per screening su patologie neurologiche, sistemiche e post-chirurgiche (Art. 348 c.p.);
  - Triage su 119 patologie eseguito server-side tramite `apiClient` (`POST /api/v1/clinical/triage-impact`, consolidando `src/logic/risk-analyzer.ts` dietro `ADR-01`) con **classificatore ternario**: `EXCLUDED` (vietato con razionale clinico), `ADAPTED` (limitazioni di ROM), `AVAILABLE` (consentito);
  - Pianificazione periodizzata dinamica da 4 a 24 settimane (6 mesi) con modelli DUP (Daily Undulating Periodization) o blocchi e settimane di scarico programmate (`-40%` volume reale, `DELOAD_VOLUME_FACTOR = 0.6`);
  - Personalizzazione manuale di serie, reps, carichi ed esercizi con spiegazioni AI 70% server-side ancorate a metadati scientifici (`src/data/sources.ts` con DOI);
  - **Esportazione multi-formato in 4 estensioni via `UnifiedExportService`:** PDF, Excel (`.xlsx` totalmente sbloccato `protected: false`), Word (`.docx`) e Notes;
  - Vincoli Tier 2: schede prive di video interni, **NO chatbot, NO RAG vettoriale**, salvataggio su `silo1_pro`.
- **Riferimenti Architetturali:** `09-software-2-flow-3b-macrocycle-ai-triage119.md`, `MASTER-FLOWCHART-REGISTRY.md` (#09), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md`.
- **File Target in `src/`:**
  - `src/features/programming/AnamnesticTriageWizard.tsx` (Estensione flusso su `WorkoutWizardView.tsx` con guardia `isClinicalStaff(role)`)
  - `src/features/programming/MacrocyclePeriodizationView.tsx` (Timeline interattiva 4-24 settimane con DUP e scarico `-40%`)
  - `src/services/api/contracts.ts` (Delega triage 119 e periodizzazione a `T7EngineAdapter` — nessuna duplicazione client di `anamnestic-triage-engine.ts`)
  - `src/services/export/UnifiedExportService.ts` (Generatore export sbloccato in 4 formati: XLSX `protected: false`, PDF, DOCX, Notes)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02, 05 (Excel `protected: false`).
- **Vincoli di Sicurezza & Isolamento:** Gli esercizi `EXCLUDED` dalle 119 patologie non possono comparire nella scheda generata (nessun fallback silenzioso su `allExercises`). Excel privo di password o celle bloccate. `0` violazioni `depcruise`. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica classificatore ternario, `isClinicalStaff(role)`, `-40%` scarico su 24 settimane ed export XLSX editabile. `py test_check.py` superato.

### [x] TASK-022: Team Microcycle MD-X, Coach Style Cloning & 52-Week Season (FLOW-3C #15 - Tier 3)
- **Dipendenze:** Richiede: `TASK-013`, `TASK-016`, `TASK-021`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della programmazione stagionale d'élite per club:
  - *Modello Microciclico MD-X:* Struttura settimanale calibrata sul Match Day (con gestione settimane congestionate a 2-3 gare) e split automatico tra Titolari e Panchinari/Riserve tramite costante esplicita `MINUTES_STARTER_THRESHOLD = 60`;
  - Pianificazione annuale virtualizzata estesa all'intera stagione agonistica (fino a 52 settimane);
  - Integrazione diretta con Data Analisi per carichi, antropometria e test storici;
  - Condivisione schede all'atleta con video 4K dimostrativi ed errori da evitare;
  - **Clonazione dello stile del coach (Style-Cloning tramite RAG):** eseguita esclusivamente su Silo 2 Bunker KMS server-side (`coach_methodology_embeddings`), mai su `vector-store.ts` locale;
  - Protocolli avanzati di riabilitazione e Return to Play (RTP) convalidati con lo staff medico (`isClinicalStaff(role)`).
- **Riferimenti Architetturali:** `15-software-3-flow-3c-team-microcycle-mdx.md`, `MASTER-FLOWCHART-REGISTRY.md` (#15), `00-GLOSSARIO-TERMINI-TECNICI.md#microciclo-md-x-modello-titolari-vs-panchinari`.
- **File Target in `src/`:**
  - `src/features/programming/TeamMicrocycleMDXView.tsx` (Dashboard microciclo MD-X con `MINUTES_STARTER_THRESHOLD` e settimane congestionate)
  - `src/features/programming/AnnualSeasonPlanner.tsx` (Pianificatore annuale virtualizzato 52 settimane)
  - `src/features/programming/CoachStyleCloningCard.tsx` (Configuratore lessico/principi verso Silo 2 KMS via `apiClient`)
  - `src/features/programming/RtpRehabProtocolPlanner.tsx` (Pianificatore RTP a 6 fasi con approvazione `isClinicalStaff(role)`)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo2_club_bunker`. Avanzamento fasi RTP protetto da firma clinica. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Calcolo corretto dei target MD-X (incluse settimane multi-match) e gating RTP clinico. `py test_check.py` superato.

### [x] TASK-023: Readiness Section — I 6 Pilastri Metodologici (FLOW-3C #15 - Tier 3 ONLY)
> **Riconciliazione (2026-12-19):** Unificata l'implementazione PC Fisso (`002840d`, Regola 11, `#dashboard`, `#readiness` canonico) con il ramo Portatile (`d93ad9e`, `#pvt-b`, tab Readiness in `ProgrammingView`, `TASK-024..030`).
- **Dipendenze:** Richiede: `TASK-006`, `TASK-014`, `TASK-022`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della sezione Readiness d'élite basata sui 6 pilastri scientifici non negoziabili (con elaborazione predittiva rigorosamente server-side `ADR-01`):
  1. *Protocollo PVT-B (3 minuti):* Misurazione dell'attenzione sostenuta del SNC con stimolo visivo randomizzato (`ISI` `1000-4000 ms`), Median RT, velocità reciproca `1/RT`, variabilità intra-individuale, lapsus calibrati su **`PVTB_LAPSE_THRESHOLD_MS = 355`** (importato da `src/types/readiness.ts`, no `500 ms`) e false starts (`< 100 ms`), con **acquisizione `requestAnimationFrame` + `pointerdown.timeStamp` a risoluzione millisecondo e invalidazione automatica su evento `visibilitychange`**;
  2. *Segregazione contestuale (Dual Testing Protocol):* Test Mattutino a Digiuno vs Pre-Sessione Acuta;
  3. *Decoupled Readiness Sub-Scores (4 Domini Indipendenti):* Esposizione separata dei **4 domini ufficiali allineati a `src/types/readiness.ts`** (Fisiologico, Neurocognitivo, Neuromuscolare, Tolleranza Carico) per prevenire il mascheramento di deficit acuti;
  4. *Standardizzazione Robust Z-Score (MAD) Server-Side:* Normalizzazione non parametrica calcolata su rolling window a 28 giorni lato server con **gestione singolarità `MAD === 0`** (fallback `1.2533 * MeanAD` -> `0`) e stato `CALIBRATING_BASELINE` per `samples.length < 7`;
  5. *Architettura Rischio Infortuni a Due Fasi Server-Side (`ADR-01`):* Fase 1 Matrice Deterministica Red Flag (hard stop su asimmetria `> 15%`, spike ACWR `> 1.50`, deficit neurale PVT) -> Fase 2 Modello multivariato su serie storiche longitudinali di squadra su Silo 2 Bunker KMS (100% Tier 3);
  6. *Supporto preventivo AI con modulazione mirata del carico:* Prescrizione selettiva degli stimoli tramite `ClinicalRedFlagAlert` (`TASK-010D`).
- **Riferimenti Architetturali:** `15-software-3-flow-3c-team-microcycle-mdx.md` (Sez. Readiness), `src/types/readiness.ts`, `00-GLOSSARIO-TERMINI-TECNICI.md#pvt-b-brief-psychomotor-vigilance-task-3-min`.
- **File Target in `src/`:**
  - `src/features/readiness/PvtBTestModal.tsx` (Test PVT-B 3 min con `rAF + pointerdown`, `PVTB_LAPSE_THRESHOLD_MS = 355` e invalidazione `visibilitychange`)
  - `src/features/readiness/DualTestingProtocolCard.tsx` (Comparatore contestuale Mattutino vs Pre-Sessione)
  - `src/features/readiness/DecoupledSubScoresChart.tsx` (Chart per i 4 domini disaccoppiati allineati a `src/types/readiness.ts`)
  - `src/features/readiness/LoadModulationAdvisory.tsx` (Pannello prescrizione selettiva carichi da DTO server `apiClient`)
  - `src/features/readiness/ReadinessDashboardView.tsx` (Dashboard master Readiness Atleta e Squadra con `ViewStateContainer` e `FeatureGate`)
  - `src/features/readiness/index.ts` (Barrel file readiness — nessun motore `RobustZScoreEngine`/`TwoPhaseInjuryRiskModel` nel client)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`, `react-ts-reverse-architect`. Regole: 01, 02 (riuso costanti da `src/types/readiness.ts`).
- **Vincoli di Sicurezza & Isolamento:** Algoritmi predittivi, Z-Score MAD e Two-Phase Injury Risk Model protetti al 100% server-side (`ADR-01` / `depcruise`). Esclusiva Tier 3 (`silo2_club_bunker`). Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica acquisizione millisecondo `rAF + pointerdown`, invalidazione `visibilitychange`, `PVTB_LAPSE_THRESHOLD_MS = 355`, gestione `MAD = 0` e `< 7` campioni lato contratto server, 4 domini readiness. `py test_check.py` superato.

---

## MACRO-SEZIONE 7: Data Analisi, Video Biomeccanica, VBT & Telemetria (Colonna 4 / Flow 4A, 4B, 4C)

### [x] TASK-024: Determinist Goniometer & Angle Extraction (FLOW-4A #04 - Tier 1)
- **Dipendenze:** Richiede: `TASK-002`, `TASK-009`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della revisione biomeccanica deterministica per atleti amatoriali:
  - Video player locale HTML5 e supporto immagini statiche (`.jpg`/`.png`) basati su `VideoTimelineCanvas` (`TASK-010D`) con stepping controllato via `requestVideoFrameCallback` e normalizzazione `PointerEvents` (`touch-action: none`, `devicePixelRatio`);
  - Goniometro digitale manuale 2D (modalità `ANGLE` da benchmark Kinepose): posizionamento drag-and-drop di 3 marker su vertici articolari con selettore `AngleConvention` (`INCLUDED_ANGLE | FLEXION_COMPLEMENT`);
  - Calcolo trigonometrico puro con arcocoseno del prodotto scalare protetto da clamping `[-1, 1]` contro singolarita IEEE-754 e soglia lunghezza minima segmento;
  - Tabella readout angolare in sola lettura in gradi sessagesimali (`tabular-nums`);
  - Vincoli inviolabili Tier 1: **Zero AI, Zero RAG, Zero Wearable, nessuna correlazione con programmazione o altre sezioni**, salvataggio opzionale su `silo1_consumer` (solo `points_json` e `angle_degrees`, mai file video raw).
- **Riferimenti Architetturali:** `04-software-1-flow-4a-wearable-sync.md`, `MASTER-FLOWCHART-REGISTRY.md` (#04), `ADR-04-librerie-e-limiti-piattaforma.md`, `ui-research/biomechanics-video-analysis-spec.md`.
- **File Target in `src/`:**
  - `src/features/analysis/DeterministGoniometerView.tsx` (Overlay su `VideoTimelineCanvas` per video o immagine statica)
  - `src/features/analysis/TrigonometricAngleEngine.ts` (Calcolo geometrico angoli tra 3 coordinate con clamp `[-1, 1]` e `AngleConvention`)
  - `src/features/analysis/JointAngleReadoutCard.tsx` (Card readout angolare in font tabulare con unità obbligatoria `°`)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Nessuna chiamata a modelli neurali o API esterne. Nessun wearable collegabile. Cablaggio immediato in `AnalysisView.tsx` / `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Calcolo corretto dell'angolo tra vettori (`0°..180°`) senza `NaN` e stepping `requestVideoFrameCallback`. `py test_check.py` e `npm run typecheck` verificati con 0 errori.

### [x] TASK-025: AI 70% Real-Time Live Camera & T7 Wearable BLE (FLOW-4B #10 - Tier 2)
- **Dipendenze:** Richiede: `TASK-006`, `TASK-024`, `TASK-010C`, `TASK-040`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'analisi biomeccanica avanzata per professionisti:
  - Acquisizione live camera WebRTC (`30/60fps ideal`, mai `exact: 60`) con estrazione **on-device dei landmark 2D** via `@mediapipe/tasks-vision` in Web Worker (`OffscreenCanvas`, `ADR-04`), inviando al backend AI 70% solo payload JSON leggeri (~2 KB/frame, zero streaming raw 1080p60 a `< 45 ms`);
  - **Salvataggio esclusivo in Data Analisi Silo 1 Pro (`silo1_pro`):** il video e le correzioni trascritte vengono salvate in `pro_analysis_sessions` (**divieto assoluto di salvataggio nel Catalogo Esercizi**, database separati);
  - Condivisione video e analisi vincolata al rapporto **strettamente 1:1** con il singolo atleta assistito (`403` bloccante senza auto-selezione di altro atleta);
  - **Compatibilità esclusiva Wearable marchio T7:** verifica crittografica GATT Service UUID + `POST /api/v1/telemetry/t7-device-handshake` e parsing dedicato `parseT7LactatePacket` (`BleContext.tsx`), con banner fallback esplicito su iOS Safari (`!isBluetoothSupported`);
  - **Stima Soglie Lattato (`LactateThresholdEstimator`):** richiede obbligatoriamente campioni completi **`{ step, externalLoad, hrBpm, bloodLactateMmolL }`** (o mostra un **avviso esplicito di proxy FC non calibrato**, vietando stime `2.0/4.0 mmol/L` dalla sola frequenza cardiaca BLE).
- **Riferimenti Architetturali:** `10-software-2-flow-4b-vbt-pap-biomechanics.md`, `MASTER-FLOWCHART-REGISTRY.md` (#10), `ADR-04-librerie-e-limiti-piattaforma.md`, `ui-research/biomechanics-video-analysis-spec.md`.
- **File Target in `src/`:**
  - `src/features/analysis/LiveCameraCorrectionView.tsx` (Camera WebRTC + `@mediapipe/tasks-vision` Web Worker + badge correzione AI 70% via `apiClient`)
  - `src/features/analysis/T7WearableSyncPanel.tsx` (Pannello BLE T7 handshake + fallback iOS Safari)
  - `src/features/analysis/LactateThresholdEstimator.ts` (Adapter validazione step-test con `{ step, externalLoad, hrBpm, bloodLactateMmolL }` o warning proxy FC non calibrato)
  - `src/features/analysis/OneToOneAnalysisShareModal.tsx` (Modale con `useModalDialog` per condivisione 1:1 senza bypass `403`)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Rifiuto sensori terzi in Tier 2 tramite handshake GATT server-side. Nessun salvataggio verso il Catalogo Esercizi. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Estrazione landmark in Worker, handshake T7 verificato, validazione payload lattato reale o warning esplicito HR proxy. `py test_check.py` superato.

### [x] TASK-026: Universal VBT & Profilo Forza-Velocità
- **Dipendenze:** Richiede: `TASK-002`, `TASK-010C`, `TASK-040` (rimossa falsa dipendenza da `TASK-025`).
- **Descrizione & Obiettivo Funzionale:** Consolidamento del modulo VBT (Velocity Based Training) e PAP in Data Analisi conforme ad `ADR-01`:
  - *Parser Universale Disomogeneo:* Estensione e consolidamento di `src/parser/` (CSV/Excel `ArrayBuffer` via `exceljs` senza scartare `loadVal <= 0`): upload manuale CSV/XLSX ed encoder T7 in Tier 2; encoder terzi (Vitruve, GymAware, Beast, Speed4Lifts, pedane di forza) gated a **Tier 3**;
  - *Modellazione Matematica Server-Side (`ADR-01`):* `useVbtAnalysis.ts` e `usePAPAnalysis.ts` operano come Thin-Client adapter verso `apiClient` (`POST /api/v1/vbt/calculate-profile` e `POST /api/v1/pap/analyze-potentiation`), eliminando divergenze locali (supporto `regressionModel` lineare/quadratico, filtro outlier IQR sui residui, `bodyMassKg` per esercizi a corpo libero/squat, $F_0$ in Newton $\text{N}$, $v_0$ in $\text{m/s}$, $P_{\max}$ in $\text{W}$, stima $1\text{RM}$ a MVT `0.30 m/s` con CI 95% e zone Bryan Mann);
  - *Test PAP (Post-Activation Potentiation):* Consolidamento di `src/components/pap/PAPAnalysisView.tsx` dentro `AnalysisView.tsx` con t-Student appaiato, Cohen's $d$ (`pooledSD`), `ci95` protetto per `n <= 3` ed `MDC 95%`.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 3 Modulo M05), `api-contracts-spec.json`, `src/services/api/contracts.ts`, `00-GLOSSARIO-TERMINI-TECNICI.md#vbt-velocity-based-training`.
- **File Target in `src/`:**
  - `src/parser/file-readers.ts` (Estensione supporto `ArrayBuffer` `.xlsx` e gestione sicura delimitatori)
  - `src/features/analysis/ForceVelocityProfiler.tsx` (Grafici neon Chart.js per curva F-V lineare/polinomiale e potenza da DTO server)
  - `src/components/pap/PAPAnalysisView.tsx` (Consolidamento vista PAP in `AnalysisView` con t-Student, `pooledSD` e MDC 95%)
  - `src/features/analysis/useVbtAnalysis.ts` (Adapter Thin-Client verso `apiClient` con gating encoder Tier 2 vs Tier 3)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02 (costanti `DEFAULT_MVT_VELOCITY_MPS = 0.30;`, `IQR_MULTIPLIER = 1.5;`).
- **Vincoli di Sicurezza & Isolamento:** Calcoli OLS, Samozino F-V e 1RM protetti al 100% server-side (`ADR-01` / `depcruise` `0` violazioni). Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Rispetto test case matematici in `api-contracts-spec.json`; zero `NaN` con `n = 3`; gating encoder Tier 2/3 verificato. `py test_check.py` superato.

### [x] TASK-027: Kinepose Kinematic Viewport & Sprint Gait Cockpit (FLOW-4C #16 - Tier 3)
- **Dipendenze:** Richiede: `TASK-024`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della suite cinematica Kinepose-grade completa per club d'élite:
  - **Split-Screen Kinematic Viewport (`VIDEO | STICKMAN`):** basato su `VideoTimelineCanvas` (`TASK-010D`), layout 16:9 GPU-composited (`clip-path: inset`) con handle centrale dorato draggabile (`#fbbf24`), sincronizzato via `requestVideoFrameCallback` in slow-motion `0.25x/0.5x` con il gemello cinematico vettoriale da payload server GPU;
  - **Calibrazione Omografica Obbligatoria a 4 Punti (`GroundCalibrationStep`):** matrice di omografia planare $3\times 3$ su 4 punti noti a terra; **se non calibrato**, i readout metrici (`10 M TIME`, `STEP`) mostrano esplicitamente `--` senza stime fittizie (`ADR-04`);
  - **Hero KPI Strip & Precision Filmstrip Timeline:** 4 card (`10 M TIME`, `CONTACT` GCT in ms, `FLIGHT` in ms, `STEP` in m) e filmstrip alimentata da sprite/thumbnail generate server-side (prevenzione OOM iOS Safari) con forensic watermark anche su Snapshot PNG;
  - **Sprint Profile Card (`DRIVER` vs `BOUNCER`), Stride Waveform & Bilateral Joint Matrix (4x2):** grafici `Chart.js` (`radar` e `line`) e tabella `tabular-nums` alimentati da `POST /api/v1/video/analyze-biomechanics`.
- **Riferimenti Architetturali:** `ui-research/biomechanics-video-analysis-spec.md`, `16-software-3-flow-4c-gps-adaptive-zscore.md`, `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#gct-ground-contact-time`.
- **File Target in `src/`:**
  - `src/features/analysis/video-biomechanics/SplitKinematicViewport.tsx` (Viewport split `VIDEO | STICKMAN` con `clip-path` e `requestVideoFrameCallback`)
  - `src/features/analysis/video-biomechanics/GroundPerspectiveGridOverlay.tsx` (Calibrazione omografica 4-punti e griglia metrica 10m..1m con stato `--`)
  - `src/features/analysis/video-biomechanics/HeroKpiStrip.tsx` (Quartetto card KPI ad alto contrasto)
  - `src/features/analysis/video-biomechanics/FilmstripTimelineScrubber.tsx` (Filmstrip con sprite server-side, playhead, snapshot watermarked)
  - `src/features/analysis/video-biomechanics/SprintProfileRadarCard.tsx` (Card Driver/Bouncer con `Chart.js` polar/radar)
  - `src/features/analysis/video-biomechanics/StrideWaveformCard.tsx` (Grafico estensione ciclo del passo bilaterale L/R)
  - `src/features/analysis/video-biomechanics/BilateralJointMatrix.tsx` (Matrice 4x2 Knee, Hip, Ankle, Elbow in `tabular-nums`)
  - `src/features/analysis/video-biomechanics/index.ts` (Barrel file video biomeccanica)
- **Strategia & Strumenti:** Skills: `ui-ux-pattern-extractor`, `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02, 03.
- **Vincoli di Sicurezza & Isolamento:** Esclusiva Tier 3 (`silo2_club_bunker`). Zero emoji (solo icone SVG lineari). Unita SI obbligatorie (`ms`, `m`, `s`, `°`). Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Stato `--` prima della calibrazione 4-punti; drag fluido split handle; snapshot con watermark forense. `py test_check.py` superato.

### [x] TASK-028: Team GPS/HRV Fusion, Dual-Role Weighting & Fallback Cold Start (FLOW-4C #16 - Tier 3)
- **Dipendenze:** Richiede: `TASK-013`, `TASK-014`, `TASK-026` (rimossa falsa dipendenza da `TASK-027`).
- **Descrizione & Obiettivo Funzionale:** Implementazione della dashboard di monitoraggio carico della rosa con elaborazione integrale server-side su Cloud Run `Engine 3` & `Engine 5` (`ADR-01` via `apiClient`):
  - *Fusione GPS/HRV Server-Side:* Coupling lagged (`24-72 h`) tra carico esterno GPS (distanza totale, HSR, accelerazioni da qualsiasi vendor) e carico interno `ln(rMSSD)` / Robust Z-Score (`POST /api/v1/team/z-score-microcycle`), senza mai scaricare serie storiche Art. 9 grezze dell'intera rosa nel browser;
  - *Ponderazione Doppio Ruolo Tattico:* Normalizzazione con invariante $w_1 + w_2 = 1.0$ e guardia `0` minuti giocati (`0/0`), con mapper canonico tra `TacticalRole` (`src/types/athlete.ts`) e codici OpenAPI;
  - *Fallback Cold Start a 3 Livelli (< 6 mesi):* `individual >= 28d` -> `club cohort n >= 3` -> `Silo 3 benchmark +/- 20%` calcolato server-side;
  - *Esportazione Universale Multi-Formato:* `.xlsx` sbloccato (`protected: false`) e `.csv` client/server tramite `UnifiedExportService`, mentre `.pptx`, `.docx` e dossier multi-atleta pesanti sono generati esclusivamente da Cloud Run `Engine 5` (`POST /api/v1/club/analysis/export-dossier`, `ADR-04`).
- **Riferimenti Architetturali:** `16-software-3-flow-4c-gps-adaptive-zscore.md`, `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 3 Modulo M06), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#z-weighting-gestione-doppio-ruolo-tattico`.
- **File Target in `src/`:**
  - `src/features/analysis/TeamLoadFusionView.tsx` (Dashboard UI fusione GPS/HRV e coupling lagged da DTO `Engine 3`)
  - `src/features/analysis/DualRoleWeightingPanel.tsx` (Configuratore pesi doppio ruolo con mapper `TacticalRole` e validazione `w1 + w2 = 1.0`)
  - `src/features/analysis/ColdStartCohortBadge.tsx` (Indicatore visivo livello fallback Cold Start e banda `+/- 20%`)
  - `src/services/export/UnifiedExportService.ts` (Routing export dossier `.pptx`/`.docx`/`.pdf` su `Engine 5` e `.xlsx` `protected: false`)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02, 05.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo2_club_bunker`. Calcoli e aggregati rosa protetti server-side (`ADR-01` / GDPR Art. 9). Nessun `.pptx` generato in RAM browser iOS. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica somma pesi `= 1.0` senza `NaN`, fallback 3 livelli ed export `.xlsx` sbloccato. `py test_check.py` superato.

### [x] TASK-029: Cross-Module Baseline Bridge & Private Role-Based RAG (FLOW-4C #16 - Tier 3)
- **Dipendenze:** Richiede: `TASK-023`, `TASK-028`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del ponte bidirezionale che collega Data Analisi, Programmazione (#15) e Catalogo (#14) con architettura server-side `RLS-Before-LLM`:
  - *Cross-Module Baseline Bridge:* Aggiornamento controllato della baseline stagionale server-side (separato dalla readiness acuta, filtrato da outlier MAD/IQR);
  - *Caricamento Universale Multi-Formato & Audio (`Engine 4`):* Upload sicuro verso `POST /api/v1/club/analysis/universal-upload` per PDF, Excel, Word e note vocali (`MediaRecorder` `audio/mp4` su iOS Safari / `audio/webm` su Chromium); ASR Whisper, OCR, chunking e `pgvector` (`VECTOR(768)`) girano **esclusivamente sul server** (`ADR-04`, dismissione completa di `src/rag/vector-store.ts` locale per flussi Tier 3);
  - *Role-Based RAG Enclave & Conflict Alert Deterministico:* Il backend Silo 2 KMS applica PostgreSQL `FORCE ROW LEVEL SECURITY` (`RLS-Before-LLM`) prima di invocare l'LLM, affiancato da `club_conflict_rules` deterministiche validate dal medico (Human-in-the-Loop) con citazioni anonimizzate verso i non clinici (Art. 348 c.p.).
- **Riferimenti Architetturali:** `16-software-3-flow-4c-gps-adaptive-zscore.md` (Sez. RAG), `MASTER-FLOWCHART-REGISTRY.md` (#16), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#role-based-rag-controllo-accessi-gerarchico-medico-s-c-atleta`.
- **File Target in `src/`:**
  - `src/features/analysis/CrossModuleBaselineBridge.ts` (Adapter Thin-Client verso `apiClient` per sync baseline stagionale)
  - `src/features/analysis/RoleBasedRagProxyPanel.tsx` (Interfaccia UI upload multi-formato/audio e query verso enclave Silo 2 `RLS-Before-LLM`)
  - `src/features/analysis/ConflictAlertBanner.tsx` (Banner basato su `ClinicalRedFlagAlert` per conflitti deterministici scheda/referto)
  - `src/features/analysis/ClubVaultExerciseSaver.ts` (Connettore API per esportazione clip con correzioni nella vault di club)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Zero parsing clinico, OCR, ASR o `pgvector` nel client (`ADR-01` / `ADR-04`). Dati medici sensibili filtrati da PostgreSQL RLS prima dell'LLM. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Scatto deterministico `ConflictAlertBanner` e isolamento per ruolo verificato lato API. `py test_check.py` superato.

---

## MACRO-SEZIONE 8: Libreria Fonti Scientifiche & AI Studio (Colonna 5 / Flow 5A, 5B, 5C)

### [x] TASK-030: Open Access Scientific Archive (FLOW-5A #05 - Tier 1)
- **Dipendenze:** Richiede: `TASK-009`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Estensione dell'archivio pubblico di letteratura scientifica (`SourcesView.tsx` esistente) per atleti amatoriali:
  - Consultazione dell'archivio dei 322 paper PubMed (`src/data/sources.ts`) arricchito con `pmid`, `doi?`, `isOpenAccess`, `muscleTargets`, `trainingCategory`, unificando `ScientificPaper`/`ScientificSource` in `ScientificSourceRecord`;
  - Barra di ricerca testuale e filtri avanzati per patologia, distretto muscolare, categoria di allenamento e anno di pubblicazione;
  - Accesso esclusivo agli studi pubblici e gratuiti (Open Access) via `FeatureGate`;
  - Vincoli Tier 1: sola lettura, nessun accesso alle Schede di Sintesi Premium, blocco download/modifiche e divieto di accesso all'Area Studio, **NO AI, NO RAG**.
- **Riferimenti Architetturali:** `05-software-1-flow-5a-together-social-b2c.md`, `MASTER-FLOWCHART-REGISTRY.md` (#05), `00-GLOSSARIO-TERMINI-TECNICI.md#open-access-papers-studi-scientifici-pubblici-e-gratuiti`.
- **File Target in `src/`:**
  - `src/features/sources/SourcesView.tsx` (Estensione vista esistente con `ViewStateContainer`, `FeatureGate` e filtro Open Access Tier 1)
  - `src/features/sources/SourcesFilterBar.tsx` (Barra filtri multidistretto, sport, patologia e anno)
  - `src/features/sources/PaperDetailModal.tsx` (Estensione modale con `useModalDialog`, metadati unificati e link DOI)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Nessuna chiamata a modelli AI; visualizzazione in sola lettura in Tier 1. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Tutti i 322 paper ricercabili con latenza `< 50 ms` e gating Open Access Tier 1. `py test_check.py` superato.

### [x] TASK-031: Premium Synthesis, Commissione & In-App Offline Study Area (FLOW-5B #11 - Tier 2)
- **Dipendenze:** Richiede: `TASK-003`, `TASK-030`, `TASK-010C`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della libreria scientifica professionale per preparatori e fisioterapisti P.IVA:
  - Accesso gratuito alle **Schede Tecniche di Sintesi** relative a studi internazionali a pagamento/privati (metodologia, risultati chiave, applicazioni pratiche e link DOI nel pieno rispetto del copyright);
  - Segnalazione studi mancanti tramite DOI/PMID (lookup Crossref instradato via backend `apiClient`/`SyncQueue`, mai fetch diretto browser) e invio ricerche/tesi inedite alla **Commissione Scientifica T7**;
  - **Area Studio Digitale In-App (Offline su `AthleteScopedStorage` `STORE_STUDY_NOTES`):** banco di lavoro digitale con rendering PDF lazy singola pagina e DPI cap (`pdfjs-dist` worker self-hosted, `ADR-04`), strumenti di studio (evidenziatore, matita, gomma, note testuali) e mappe concettuali vettoriali SVG a costo cloud zero;
  - Vincoli Tier 2: **NO AI, NO RAG**.
- **Riferimenti Architetturali:** `11-software-2-flow-5b-together-pro-business.md`, `MASTER-FLOWCHART-REGISTRY.md` (#11), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#area-studio-digitale-in-app-offline-indexeddb`.
- **File Target in `src/`:**
  - `src/features/sources/PremiumSynthesisCard.tsx` (Visualizzatore schede di sintesi strutturate copyright-safe)
  - `src/features/sources/StudyAreaDigitalDesk.tsx` (Viewer `pdfjs-dist` lazy singola pagina + canvas annotazioni e mappe SVG)
  - `src/features/sources/ScientificCommissionSubmissionModal.tsx` (Modale `useModalDialog` per invio proposte via `SyncQueue`)
  - `src/features/sources/useStudyArea.ts` (Hook persistenza note su `AthleteScopedStorage` `STORE_STUDY_NOTES`)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Funzionamento offline su `AthleteScopedStorage` (unico DB, nessun secondo `T7_StudyArea_DB`). Dati personali del professionista protetti per scope. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Persistenza appunti verificata su `AthleteScopedStorage`; rendering PDF iOS-safe entro budget RAM. `py test_check.py` superato.

### [x] TASK-032: Academic Quality Indicators, Bollettino & 1-Click RAG Sync (FLOW-5C #17 - Tier 3)
- **Dipendenze:** Richiede: `TASK-010C`, `TASK-031` (rimossa falsa dipendenza bloccante da `TASK-029`).
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'AI Studio scientifico d'élite per club e ricercatori:
  - Visualizzazione indicatori di qualità accademica: livelli di evidenza **CEBM Oxford (Livelli da I a V)** derivati deterministicamente lato server da metadati certificati e Quartili **ISI JCR (Q1-Q4)** (solo su dataset licenziato, mai inventati);
  - **Bollettino Settimanale Accademico:** feed rassegna stampa settimanale server-side filtrato per discipline sportive del club;
  - **AI Studio 100% Server-Side:** sintesi istantanea, spiegazione didattica e traduzione tecnica multilingua via `apiClient`;
  - Chatbot documentale interattivo contestuale al singolo studio (connesso al client SSE condiviso con `TASK-042`);
  - **Integrazione diretta RAG (1-Click Sync):** pulsante verso `RagIngestionService` condiviso (`POST /api/v1/club/sources/rag-sync`) nel Bunker Silo 2 KMS (`pgvector` `VECTOR(768)` HNSW, zero ingestion locale `src/rag/vector-store.ts`).
- **Riferimenti Architetturali:** `17-software-3-flow-5c-tactical-video-cv.md`, `MASTER-FLOWCHART-REGISTRY.md` (#17), `00-GLOSSARIO-TERMINI-TECNICI.md#indicatori-di-qualita-scientifica-cebm-oxford-e-quartili-jcr`.
- **File Target in `src/`:**
  - `src/features/sources/CebmQualityBadges.tsx` (Badge visivi livello evidenza CEBM Oxford I-V e Quartili JCR Q1-Q4)
  - `src/features/sources/WeeklyScientificBulletin.tsx` (Feed rassegna stampa accademica settimanale personalizzata)
  - `src/features/sources/StudyChatbotPanel.tsx` (Chatbot documentale contestuale via `apiClient` SSE)
  - `src/features/sources/OneClickRagSyncButton.tsx` (Pulsante sync verso `RagIngestionService` Silo 2 KMS via `SyncQueue`)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `sports-science-biometrics-guard`. Regole: 01, 02, 04.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo2_club_bunker` (`VECTOR(768)`). Classificazione evidenze conforme a Regola 04. Zero RAG locale. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Sincronizzazione 1-click verso `apiClient` funzionante; badge CEBM/JCR visualizzati correttamente. `py test_check.py` superato.

---

## MACRO-SEZIONE 9: Preferiti Multi-Tier (Colonna 6 / Flow 6A, 6B, 6C)

### [x] TASK-033: Linear Relational Bookmarks (FLOW-6A #06 - Tier 1)
- **Dipendenze:** Richiede: `TASK-017`, `TASK-020`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Consolidamento dell'archivio Preferiti (`FavoritesView.tsx` e `useFavorites.ts`) per atleti amatoriali:
  - Lista lineare piatta basata su puntatori relazionali deterministici su Silo 1 (`user_favorites`) ed `AthleteScopedStorage` (`STORE_FAVORITES_CACHE`), zero duplicazione media;
  - Salvataggio rapido sia di **esercizi 3D** (dal Catalogo #02) sia di **schede pre-confezionate** (dalla Programmazione #03);
  - Aggiornamento istantaneo del contatore badge numerico nella Global Navigation Shell con `formatBadgeCount()` (`99+`) e correzione grammaticale singolare/plurale (`1 esercizio salvato`);
  - Vincoli inviolabili Tier 1: `customExercises` bloccato/nascosto via `FeatureGate`, NO sottocartelle, NO tag, NO fonti scientifiche, NO video custom, NO template, NO Data Analisi.
- **Riferimenti Architetturali:** `06-software-1-flow-6a-movely-desk-care.md`, `MASTER-FLOWCHART-REGISTRY.md` (#06), `00-GLOSSARIO-TERMINI-TECNICI.md#lista-lineare-preferiti-tier-1-base`.
- **File Target in `src/`:**
  - `src/features/favorites/FavoritesView.tsx` (Estensione vista lineare piatta per esercizi 3D e schede base `#03`)
  - `src/features/favorites/BookmarkToggleBtn.tsx` (Pulsante icona segnalibro con stato reattivo)
  - `src/hooks/useFavorites.ts` (Adapter scoped su `AthleteScopedStorage` + `SyncQueue` con blocco `customExercises` in Tier 1)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Nessuna sottocartella ammessa; scoping per `userId`/`siloPartition` senza `localStorage` globale. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Aggiunta/rimozione immediata preferito, supporto schede `#03`, plurale corretto e allineamento contatore badge. `py test_check.py` superato.

### [x] TASK-034: Thematic Folders, Custom Tags & Template Bookmarks (FLOW-6B #12 - Tier 2)
- **Dipendenze:** Richiede: `TASK-018`, `TASK-021`, `TASK-031`, `TASK-033`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dei Preferiti professionali per preparatori e fisioterapisti P.IVA su **`Silo 1 Pro`** (`silo1_pro`, correggendo il drift `MASTER-FLOWCHART-REGISTRY.md:66`):
  - Organizzazione avanzata tramite **Cartelle Tematiche a singolo livello** (gerarchie multi-livello `ltree` riservate a Tier 3) e **Tag personalizzati**;
  - Salvataggio di esercizi standard, propri video personalizzati 1080p, **template di programmi riutilizzabili** (`'program_template'` in `FavoriteItemType`) per nuovi clienti 1:1, fonti scientifiche e appunti digitali locali (`'local_study_note'` con fallback automatico alla scheda sintesi cloud su secondo dispositivo);
  - Architettura a puntatori relazionali esclusivamente su **`Silo 1 Pro`** (`pro_favorite_folders`, `pro_favorite_tags`, `pro_favorite_pointers`);
  - Vincoli Tier 2: deny-list esplicita UI + Gateway su puntatori **`DATA_ANALYSIS_*` (Data Analisi #10 NON salvabile nei Preferiti)**, divieto di condivisione di squadra (solo 1:1).
- **Riferimenti Architetturali:** `12-software-2-flow-6b-physio-rehab-rom.md`, `MASTER-FLOWCHART-REGISTRY.md` (#12), `RECONCILIATION_PROPOSAL.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#cartelle-tematiche-tag-personalizzati-preferiti-pro`.
- **File Target in `src/`:**
  - `src/features/favorites/ThematicFolderManager.tsx` (Gestore cartelle tematiche a singolo livello con modale `useModalDialog`)
  - `src/features/favorites/CustomTagFilter.tsx` (Barra filtri per tag personalizzati)
  - `src/features/favorites/ProFavoritesView.tsx` (Composizione di `FavoritesView.tsx` per cartelle, template `'program_template'` e fallback cloud note `'local_study_note'`)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio esclusivo su **`silo1_pro`** (mai Silo 2). Deny-list `DATA_ANALYSIS_*` e blocco condivisione broadcast. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Creazione cartelle singolo livello, fallback cross-device `'local_study_note'`, deny-list Data Analisi. `py test_check.py` superato.

### [x] TASK-035: Enterprise All-in-One Favorites, Team Pinning & Server-Side Medical Secret RLS (FLOW-6C #18 - Tier 3)
- **Dipendenze:** Richiede: `TASK-019`, `TASK-022`, `TASK-029`, `TASK-032`, `TASK-034`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'hub Preferiti Enterprise All-in-One per club professionistici:
  - Salvataggio di qualsiasi risorsa: video 4K, programmi stagionali complessi, report Data Analisi, articoli scientifici, documenti staff e RAG;
  - **Doppio Livello di Preferiti:** *Preferiti Personali* (visibili solo al singolo) vs *Preferiti di Team/Staff* (condivisi, con **Team Pinning** in alto di documenti e routine cruciali);
  - Albero gerarchico cartelle complesse (`PostgreSQL ltree` con indice GiST) e ricerca ibrida intelligente (Full-Text `tsvector` + semantica vettoriale `pgvector` `VECTOR(768)` HNSW) eseguiti **esclusivamente lato server su Silo 2**;
  - **Segregazione Segreto Medico Server-Side (GDPR Art. 9):** **rimosso `MedicalSecretRlsFilter.ts` come controllo di sicurezza client-side**; i referti clinici sono filtrati silenziosamente a monte da **PostgreSQL Silo 2 `FORCE ROW LEVEL SECURITY` (`RLS-Before-LLM`) + Envoy RBAC** (includendo `clinical_nutritionist` / `dietitian` oltre a medici e fisioterapisti nelle policy cliniche), con **purge immediato della sessione e cache locale (`AthleteScopedStorage.purgeSessionStorage()`) al logout o cambio ruolo** affinche nessun record `CLINICAL_GDPR_ART9` risieda mai nel browser di utenti non clinici.
- **Riferimenti Architetturali:** `18-software-3-flow-6c-medical-room-research-silo3.md`, `MASTER-FLOWCHART-REGISTRY.md` (#18), `00-GLOSSARIO-TERMINI-TECNICI.md#doppio-livello-preferiti-personali-vs-team-staff-pinning`.
- **File Target in `src/`:**
  - `src/features/favorites/TeamPinningSection.tsx` (Bacheca documenti e routine fissate in evidenza per tutta la squadra da payload server)
  - `src/features/favorites/LtreeFolderTreeView.tsx` (Navigatore ad albero gerarchico su nodi `ltree` restituiti dall'API Silo 2)
  - `src/features/favorites/HybridSearchBar.tsx` (Barra ricerca ibrida verso API server `tsvector` + `pgvector`)
  - `src/features/favorites/EnterpriseFavoritesView.tsx` (Vista Enterprise connessa a `apiClient` + hook `purgeSessionStorage` su cambio ruolo/logout — zero `MedicalSecretRlsFilter.ts` client-side)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo2_club_bunker` con `FORCE ROW LEVEL SECURITY` server-side. Zero record `CLINICAL_GDPR_ART9` inviati al client non clinico o salvati in `favorites_cache` condiviso; purge obbligatorio su logout/switch ruolo. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica API/UI che i record clinici non vengano mai ricevuti ne cachati per il ruolo Preparatore; purge sessione verificato al cambio ruolo. `py test_check.py` superato.

### [x] TASK-035B: Physio Rehab ROM, Scala VAS & Protocolli cli_01..32 (ex-#12)
- **Dipendenze:** Richiede: `TASK-014`, `TASK-024`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del workflow riabilitativo specialistico per fisioterapisti e medici sportivi (Tier 2 `silo1_pro` / Tier 3 `silo2_club_bunker`), recuperando il modulo clinico originariamente parcheggiato (`ex-#12`):
  - *Scala VAS (0-10) & Serie Longitudinali Dolore:* Acquisizione punteggio VAS pre/post seduta riabilitativa con grafico evolutivo temporale;
  - *Goniometria ROM Articolare Pre/Post Seduta:* Integrazione diretta con il motore goniometrico `TASK-024` / `VideoTimelineCanvas` (`TASK-010D`) per misurazione oggettiva dell'escursione articolare in gradi (`°`);
  - *Criteri di Avanzamento `RtpPhase` & Protocolli `cli_01..32`:* Associazione strutturata ai 32 protocolli clinici ginocchio (`ClinicalKneePrescription`, `cli_01..cli_32`) con trigger di avanzamento fase RTP e `ClinicalRedFlagAlert` in caso di peggioramento VAS/ROM.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 3 M02/M04), `schema-prisma-silo2-bunkers.prisma` (`ClinicalKneePrescription`), `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Azione 1.3).
- **File Target in `src/`:**
  - `src/features/physio/PhysioRehabView.tsx` (Vista master modulo `'physio_rehab'` protetta da `FeatureGate` `isClinicalStaff(role)`)
  - `src/features/physio/VasPainSeriesCard.tsx` (Registrazione e trend longitudinale scala VAS 0-10)
  - `src/features/physio/RomProgressionTracker.tsx` (Confronto ROM pre/post seduta in gradi `°` collegato a goniometro `TASK-024`)
  - `src/features/physio/KneeProtocolPrescriptionPanel.tsx` (Gestione protocolli `cli_01..cli_32` e progressione `RtpPhase`)
  - `src/features/physio/index.ts` (Barrel file riabilitazione)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Accesso riservato a profili sanitari abilitati (`isClinicalStaff(role)`, Art. 348 c.p. e GDPR Art. 9). Salvataggio isolato su `silo1_pro` (Tier 2) o `silo2_club_bunker` (Tier 3). Cablaggio immediato rotta `'physio_rehab'` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica trend VAS/ROM, associazione `cli_01..32` e blocco accesso a profili non sanitari. `py test_check.py` e `npm run typecheck` superati.

---

## MACRO-SEZIONE 10: Diario Nutrizione e Stile di Vita (Colonna 7 / Flow NUT-1A, 2B, 3C)

### [x] TASK-036: Consumer Body Metrics & Educational Nutritional Guides (FLOW-NUT-1A #23 - Tier 1)
- **Dipendenze:** Richiede: `TASK-001`, `TASK-009`, `TASK-010D`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del diario nutrizionale di base per utenti amatoriali:
  - Monitoraggio cronologico del peso corporeo e delle circonferenze con grafici evolutivi (`Chart.js`) e raccolta esplicita di `sex` e `ageYears` in `BodyMetricsEntry` / DTO BMR;
  - Modelli di educazione alimentare pre-confezionati con filtri per sport e regime alimentare (`DietaryPattern` allineato tra `src/types/nutrition.ts` e Silo 1);
  - Calcolatori manuali del fabbisogno calorico basale BMR (Mifflin-St Jeor / Harris-Benedict con `sex` e `ageYears`) e TDEE;
  - Test del tasso di sudorazione (formula completa Murray & Armstrong `(weightPre - weightPost + fluidIntake - urineLoss) / durationHours`, `REHYDRATION_RATIO_MIN = 1.2`..`MAX = 1.5`, guardie su `durationMinutes <= 0`, `weightPost > weightPre` e `weightPre <= 0`);
  - Guida scientifica agli integratori con classificazione oggettiva ISSN / AIS (Gruppi A, B, C, D);
  - Esportazione PDF statica in sola lettura via `UnifiedExportService` (`jspdf`); vincoli Tier 1: **Zero AI, Zero Wearable, nessun legame con Programmazione o Data Analisi**.
- **Riferimenti Architetturali:** `23-software-1-flow-nut-1a-consumer-nutrition.md`, `MASTER-FLOWCHART-REGISTRY.md` (#23), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#diario-nutrizione-e-stile-di-vita`.
- **File Target in `src/`:**
  - `src/features/nutrition/BodyMetricsTracker.tsx` (Tabella e grafici evolutivi peso/circonferenze con `sex` e `ageYears`)
  - `src/features/nutrition/NutritionalGuideCard.tsx` (Schede educative alimentari pre-confezionate)
  - `src/features/nutrition/BmrCaloricCalculator.ts` (Calcolatore BMR e TDEE deterministico con guardie matematiche)
  - `src/features/nutrition/HydrationSweatCalculator.ts` (Calcolatore completo tasso di sudorazione e reintegro idrico)
  - `src/features/nutrition/SupplementsEvidenceGuide.tsx` (Prontuario integratori con tassonomia AIS A-D)
  - `src/features/nutrition/NutritionView.tsx` (Vista master modulo Nutrizione con `ViewStateContainer` e `FeatureGate`)
  - `src/features/nutrition/index.ts` (Barrel file nutrizione)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo1_consumer`. Nessuna comunicazione con altri moduli, zero AI, zero ads (`TASK-041`). Cablaggio immediato rotta `#nutrizione` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Calcolo idratazione e BMR verificati matematicamente su edge case. `py test_check.py` superato.

### [x] TASK-037: Pro Clinical vs Coach Nutrition & Body Composition BIA (FLOW-NUT-2B #24 - Tier 2)
- **Dipendenze:** Richiede: `TASK-012`, `TASK-036`, `TASK-010B`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della nutrizione professionale con tutela legale (Art. 348 c.p. e Legge 3/2018):
  - **Split di Ruolo Legale Server-Driven:** `LegalRoleGatekeeper.tsx` puramente presentazionale guidato dai claim JWT (`TASK-010B`, mai da `localStorage` in produzione), con stripping server-side di `gram_weights` da Envoy per profili non sanitari (`NUTRITION_PRESCRIPTION_ROLES`: Medico `FNOMCEO`, Biologo Nutrizionista `FNOB`, Dietista `TSRM-PSTRP`);
  - Studio completo della composizione corporea: plicometria Jackson-Pollock a 3 e 7 pliche (con `sex` obbligatorio in `JacksonPollock7`, clamp Siri `[2%, 70%]`), bioimpedenziometria convenzionale e vettoriale (BIVA) con parametri di riferimento Piccoli et al. per ellissi R-Xc (`Math.atan2(xc, r)` e range `[200, 1200] Ohm`);
  - Pianificazione multi-giorno tarata sui grammi proteici per kg di massa magra reale (`g/kg FFM`) su giornate tipo;
  - Filtro sicurezza integratori con regola unificata caffeina (`CAFFEINE_CURFEW_HOUR_24H = 16` o soglia dose `> 200 mg` post 17:00 concordata in `RECONCILIATION_PROPOSAL.md`);
  - Importazione dispendio calorico limitata **esclusivamente a wearable a marchio T7** (handshake GATT);
  - Esportazione multi-formato via `UnifiedExportService` (`.xlsx` sbloccato `protected: false`, `.pdf`, `.docx`).
- **Riferimenti Architetturali:** `24-software-2-flow-nut-2b-pro-nutrition.md`, `MASTER-FLOWCHART-REGISTRY.md` (#24), `00-GLOSSARIO-TERMINI-TECNICI.md#tutela-legale-nutrizione-legge-3-2018-art-348-c-p`.
- **File Target in `src/`:**
  - `src/features/nutrition/LegalRoleGatekeeper.tsx` (Gatekeeper UI guidato da claim JWT per Dieta Clinica vs Educazione Coach)
  - `src/features/nutrition/BodyCompositionBiaView.tsx` (Modulo plicometria Jackson-Pollock con `sex` e BIVA Piccoli R-Xc)
  - `src/features/nutrition/FfmMealPlanner.tsx` (Pianificatore pasti FFM-based su giornate tipo)
  - `src/features/nutrition/SupplementSafetyFilter.ts` (Validatore dosaggi e curfew caffeina)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02, 05.
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo1_pro`. Blocco server-side e UI di prescrizioni grammate per ruoli non clinici. Zero ads su viste nutrizionali. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica split ruolo JWT, calcolo BIVA Piccoli e export XLSX sbloccato. `py test_check.py` superato.

### [x] TASK-038: Dynamic Team Periodization, EA/REDs & Doping Batch Verification (FLOW-NUT-3C #25 - Tier 3)
- **Dipendenze:** Richiede: `TASK-013`, `TASK-022`, `TASK-028`, `TASK-029`, `TASK-037`.
- **Descrizione & Obiettivo Funzionale:** Implementazione della nutrizione dinamica d'élite per club professionistici:
  - *Interconnessione Totale Ecosistema:* Collegamento bidirezionale con microcicli MD-X (#15) e telemetria GPS (#16) e sincronizzazione FFM verso Data Analisi;
  - **Monitoraggio Continuo Energy Availability (EA) con Guardie Matematiche:** calcolo su **media mobile a 3 e 7 giorni** con sottrazione del dispendio basale durante l'allenamento `EA = (EI - (EEE - REE_training)) / FFM`, riutilizzando la costante `LEA_THRESHOLD_KCAL_KG_FFM = 30.0` da `src/types/nutrition.ts`; **guardia esplicita su `FFM <= 0` / `< 20 kg` o assenza DEXA** (`INSUFFICIENT_BODY_COMP_BASELINE`, nessun `NaN`/`Infinity`), rifiuto `EI < 0` o `EEE < 0`, e segnalazione `high_risk_reds` quando `EEE > EI` (`EA < 0`);
  - **Red Flags Cliniche Human-in-the-Loop:** blocco automatico degli adattamenti su cali ponderali, disidratazione o amenorrea con `ClinicalRedFlagAlert` e sblocco autenticato server-side del Medico Sociale / Nutrizionista;
  - **Verifica Antidoping per Lotto Proxy Server-Side:** `DopingBatchVerifier` chiama **esclusivamente il proxy backend Corsia 3** (`POST /api/v1/nutrition/elite/doping-batch-verify` -> `antidoping_batch_registry` su Silo 2 con stato fail-safe `PENDING_VERIFICATION` — **nessuna chiamata diretta dal browser a `wetestyoutrust.com`**);
  - Chatbot nutrizionale RAG 24/7 connesso all'enclave Silo 2 KMS (`RLS-Before-LLM`, nessuna RAG locale).
- **Riferimenti Architetturali:** `25-software-3-flow-nut-3c-elite-nutrition.md`, `MASTER-FLOWCHART-REGISTRY.md` (#25), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#energy-availability-ea-sindrome-reds`.
- **File Target in `src/`:**
  - `src/features/nutrition/DynamicEnergyAvailabilityEngine.ts` (Adapter/calcolatore EA rolling 3d/7d con guardia `FFM <= 0`, `LEA_THRESHOLD_KCAL_KG_FFM`)
  - `src/features/nutrition/RedFlagsHumanInTheLoopModal.tsx` (Modale con `useModalDialog` e conferma server-side medico)
  - `src/features/nutrition/DopingBatchVerifier.ts` (Client proxy verso API server `antidoping_batch_registry` — zero fetch diretti esterni)
  - `src/features/nutrition/NutritionalRagChatbot.tsx` (Assistente nutrizionale via `apiClient` SSE su Bunker Silo 2 KMS)
  - `src/features/nutrition/MdxNutritionSync.ts` (Connettore carichi GPS microciclo verso fabbisogno glucidico)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02 (riuso `LEA_THRESHOLD_KCAL_KG_FFM = 30.0` da `src/types/nutrition.ts`).
- **Vincoli di Sicurezza & Isolamento:** Salvataggio su `silo2_club_bunker`. Zero chiamate browser dirette a `wetestyoutrust.com`. Mascheramento trigger clinici (`amenorrhea_flag`, ematici) verso coach non sanitari. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Trigger allarme REDs (`< 30.0`), stato `INSUFFICIENT_BODY_COMP_BASELINE` su `FFM <= 0`, proxy antidoping `PENDING_VERIFICATION`. `py test_check.py` superato.

### [x] TASK-038B: Silo 3 Research Hub (M10) & Opt-In GDPR ETL (ex-#18)
- **Dipendenze:** Richiede: `TASK-013`, `TASK-014`, `TASK-028`.
- **Descrizione & Obiettivo Funzionale:** Implementazione del modulo accademico M10 per universita, istituti di ricerca e data scientist accreditati su **Silo 3 De-identified Research Warehouse** (`silo3_research`, `ADR-02`), recuperando il flusso ex-#18:
  - *Interfaccia `ResearchHubView`:* Esclusiva per ruolo `researcher` tramite `FeatureGate` (`canAccessResearchWarehouse` / role check), per interrogare coorti aggregate anonimizzate (`ResearchCohort`, `AnonymizedAthleteSeries`) per disciplina, fascia d'eta e gruppo di ruolo tattico;
  - *Gestione Consenso Granulare & Revoca GDPR (`optInResearchWarehouse`):* UI e API di attivazione/revoca esplicita del consenso (vietato di default) con log audit immutabile;
  - *Contratto ETL Irreversibile HMAC-SHA256:* Verifica proiezione `DeidentifiedResearchAthlete` (`src/types/athlete.ts`) con totale assenza di PII (`name`, `surname`, `dateOfBirth`, `teamId`), registrazione in `AcademicAccessLog` ed export serie aggregate.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 2.2 ADR-02 Silo 3, Sez. 3 M10), `schema-prisma-silo3-research.prisma`, `src/types/athlete.ts`.
- **File Target in `src/`:**
  - `src/features/research/ResearchHubView.tsx` (Vista master modulo `'research_hub'` esclusiva per `researcher`)
  - `src/features/research/OptInConsentManagerCard.tsx` (Controllo attivazione/revoca `optInResearchWarehouse`)
  - `src/features/research/CohortQueryExplorer.tsx` (Filtro e preview serie aggregate anonimizzate `DeidentifiedResearchAthlete`)
  - `src/features/research/index.ts` (Barrel file research hub)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `sports-science-biometrics-guard`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Zero PII nel Silo 3. Accesso vietato a utenti privi di ruolo `researcher` e di consenso opt-in attivo dei dataset sorgente. Cablaggio immediato rotta `'research_hub'` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica assenza PII nei payload `DeidentifiedResearchAthlete` e revoca consenso GDPR. `py test_check.py` e `npm run typecheck` superati.

---

## MACRO-SEZIONE 11: Profilo Personale, Hub Dispositivi, Monetizzazione & Bridges (Layer 8)

### [x] TASK-039: Profilo Personale Utente, Dossier Salute & App Switcher 3-in-1 Bridge
- **Dipendenze:** Richiede: `TASK-010`, `TASK-010B` (rimossa falsa dipendenza da `TASK-014`; utenti Tier 1 Consumer e lavoratori Movely non dipendono dal Roster club).
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'area personale dell'utente autenticato (`#profilo`):
  - *Mio Storico Allenamenti & Card T7:* Riuso diretto di `CertifiedT7CardsHistory` (`TASK-010`) con filtri e statistiche personali su `AthleteScopedStorage`;
  - *Mio Dossier Salute & Anamnesi Personale:* Sezione riservata su `silo1_consumer`/`silo1_pro` protetta da JWT (`TASK-010B`) per consultazione referti medici personali, certificato medico e piani (punto di atterraggio SSO unidirezionale da Movely, garantendo **zero ritorno di dati Art. 9 al tenant HR Movely**);
  - *App Switcher "3-in-1" Bridge (Fase 1):* Selettore di navigazione Tier-aware per passare tra T7 Workout, Movely (`FLOW-M1`) e Together (`FLOW-TS1` Tier 1, `FLOW-TS2` Tier 2, `FLOW-TS3` Tier 3 con Ghost Mode e isolamento Silo 2) tramite `/api/v1/sso/bridge-token`.
- **Riferimenti Architetturali:** Master Flowchart (Livello 3: Profilo Personale Utente & App Switcher), `00-GLOSSARIO-TERMINI-TECNICI.md#app-switcher-3-in-1-fase-1-bridge`.
- **File Target in `src/`:**
  - `src/features/profile/UserProfileView.tsx` (Vista master profilo personale collegata a `onProfileClick` in `GlobalHeader`)
  - `src/features/profile/HealthDossierSection.tsx` (Dossier salute personale conforme a GDPR Art. 9 con limiti MIME/size upload)
  - `src/features/profile/AppSwitcherBridgeModal.tsx` (Modale `useModalDialog` per switch Tier-aware verso Movely e Together Social)
  - `src/features/profile/index.ts` (Barrel file modulo profilo)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Dati sanitari del Dossier Salute accessibili solo con sessione JWT personale (`TASK-010B`). Zero leak Art. 9 verso Movely HR. Cablaggio immediato rotta `#profilo` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Cablaggio `onProfileClick`, riuso `CertifiedT7CardsHistory` e switch SSO Tier-aware 3-in-1 funzionante. `py test_check.py` superato.

### [x] TASK-040: Device Manager Hub & Hardware Telemetry Matrix
- **Dipendenze:** Richiede: `TASK-006`, `TASK-010D` (rimosse false dipendenze da `TASK-025` e `TASK-028`).
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'hub unificato di gestione hardware e sensoristica da campo (riuso integrale di `useBle()` e `BleContext.tsx`):
  - Separazione esplicita in UI tra **Sensori Web Bluetooth GATT** (Chrome/Edge/Android) e **Import File / Cloud API** (Garmin Connect, Catapult, pedane Kistler/Hawkin via USB/SDK/CSV);
  - **Gestione Limite Piattaforma iOS Safari PWA (`ADR-04`):** rilevamento `!isBluetoothSupported` con `BlePlatformCapabilityBanner` esplicito e due fallback operativi: (1) Companion Native Bridge / Cloud Sync, (2) Import CSV/XLSX ed inserimento manuale;
  - Applicazione rigorosa della matrice hardware guidata dai claim Tier JWT (`TASK-010B`):
    - *Tier 1 Consumer:* Zero wearable collegabili (`FeatureGate`);
    - *Tier 2 Pro P.IVA:* Connessione consentita **esclusivamente a wearable proprietari a marchio T7** verificati tramite UUID GATT proprietari + handshake crittografico server (`POST /api/v1/telemetry/t7-device-handshake`), mai tramite `name.includes('t7')`;
    - *Tier 3 Elite Club:* Connessione universale (Any-Device + Cloud/File connectors);
  - Diagnostica telemetrica SI conforme ad `ADR-03` con contatore di sequenza applicativo su payload T7.
- **Riferimenti Architetturali:** Master Flowchart (Hub Dispositivi e Integrazioni), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#device-manager-hub-dispositivi`.
- **File Target in `src/`:**
  - `src/features/devices/DeviceManagerView.tsx` (Vista master pannello gestione dispositivi con separazione BLE vs Cloud/CSV)
  - `src/features/devices/DeviceScannerModal.tsx` (Modale scansione `useModalDialog` con handshake server T7 e banner iOS Safari)
  - `src/features/devices/DeviceTelemetryDiagnostics.tsx` (Pannello diagnostica frame rate, jitter e sequence counter su `useBle()`)
  - `src/features/devices/index.ts` (Barrel file device manager)
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Blocco accoppiamento sensori terzi in Tier 1 e Tier 2 verificato server-side. Normalizzazione SI conforme ad `ADR-03`. Cablaggio immediato rotta `#dispositivi` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica gating hardware, handshake T7 e banner fallback iOS Safari. `py test_check.py` superato.

### [x] TASK-041: Pannello Abbonamenti, Token AI Manager, Store T7 & Pubblicità Tier-Gated
- **Dipendenze:** Richiede: `TASK-004`, `TASK-010B` (rimossa falsa dipendenza da `TASK-039`).
- **Descrizione & Obiettivo Funzionale:** Implementazione della sezione amministrativa, economica e pubblicitaria:
  - *Gestione Abbonamento & Billing Server-Side:* Visualizzazione piano attivo dai claim JWT, upgrade tramite Stripe Checkout esterno su web e gestione fatturazione;
  - *Token AI Manager (Tier 2):* Contatore reattivo guidato dal server (`BudgetConfig`) dei Token AI consumati e residui per inferenza al 70%;
  - *Portafoglio Token Premio (`ResearchRewardWalletCard`):* Visualizzazione crediti/token guadagnati come volontario di ricerca (`FLOW-TS1`) per sblocco mesi gratuiti;
  - *Store Ufficiale T7:* Vetrina prodotti per l'acquisto dell'hardware wearable proprietario T7;
  - *Gestione Pubblicità Tier-Gated con Divieto Assoluto su Dati Clinici (GDPR Art. 9):* `TierGatedAdBanner` mostra annunci contestuali non clinici solo in Tier 1/2 e **scompare totalmente in Tier 3 (Zero Ads)**; **è tassativamente vietato montare o eseguire script/banner `TierGatedAdBanner` su viste cliniche, anamnestiche, PAR-Q+, cartella EMR, physio rehab o nutrizione** (`TASK-011`, `TASK-014`, `TASK-021`, `TASK-035B`, `TASK-036`, `TASK-037`, `TASK-039`).
- **Riferimenti Architetturali:** Master Flowchart (Pannello Abbonamenti, Token e Store / Gestione Pubblicità), `00-GLOSSARIO-TERMINI-TECNICI.md#gestione-pubblicita-tier-gated`.
- **File Target in `src/`:**
  - `src/features/monetization/SubscriptionsPanelView.tsx` (Pannello gestione abbonamento Stripe/JWT e upgrade)
  - `src/features/monetization/AiTokenUsageMeter.tsx` (Contatore consumo token AI server-side per Tier 2)
  - `src/features/monetization/ResearchRewardWalletCard.tsx` (Portafoglio token premio volontari `FLOW-TS1`)
  - `src/features/monetization/T7HardwareStoreSection.tsx` (Vetrina e-commerce per acquisto wearable T7)
  - `src/features/monetization/TierGatedAdBanner.tsx` (Slot pubblicitario con deny-list assoluta su rotte GDPR Art. 9 e Tier 3)
  - `src/features/monetization/index.ts` (Barrel file monetizzazione)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** In Tier 3 e su tutte le viste cliniche/PAR-Q+/nutrizione `TierGatedAdBanner` non renderizza alcun elemento DOM ne carica script esterni. Cablaggio immediato rotta `#abbonamenti` in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica Zero Ads in Tier 3 e su viste cliniche/nutrizione; contatore token e wallet funzionanti. `py test_check.py` superato.

### [x] TASK-042: Persistent Floating FAB Chatbot AI 24/7 (Tier 3 ONLY)
- **Dipendenze:** Richiede: `TASK-004`, `TASK-005`, `TASK-022`, `TASK-029`, `TASK-038`.
- **Descrizione & Obiettivo Funzionale:** Implementazione dell'assistente intelligente globale flottante riservato a club d'élite:
  - Pulsante Flottante (Floating Action Button - FAB) persistente in Tier 3, posizionato sopra la `BottomNav` su mobile (`bottom: calc(60px + env(safe-area-inset-bottom, 0px) + 16px)`) con scala `z-index` centralizzata per evitare collisioni sul tasto "Altro";
  - Drawer di chat accessibile (`useModalDialog` con focus trap, `Escape`, `role="dialog"`, `100dvh` per tastiera virtuale iOS) connesso al client streaming SSE condiviso con `TASK-032` e `TASK-038`;
  - Assemblaggio del contesto atleta/club eseguito **esclusivamente lato server con `RLS-Before-LLM`** su Silo 2 KMS (nessuna prompt injection o data leakage clinico nel client).
- **Riferimenti Architetturali:** Master Flowchart (Pulsante Flottante Solo Tier 3 Chatbot AI 24/7), `00-GLOSSARIO-TERMINI-TECNICI.md`.
- **File Target in `src/`:**
  - `src/features/chatbot/FloatingAiChatbotFab.tsx` (Pulsante FAB con offset safe-area sopra `BottomNav`)
  - `src/features/chatbot/GlobalAiChatbotDrawer.tsx` (Drawer di chat con `useModalDialog` e streaming SSE server-side)
  - `src/features/chatbot/useGlobalChatbot.ts` (Client conversazionale unificato `RLS-Before-LLM`)
  - `src/features/chatbot/index.ts` (Barrel file chatbot)
- **Strategia & Strumenti:** Skills: `client-server-ip-isolation`, `app-navigation-integrator`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Esclusiva Tier 3 (non renderizzato in Tier 1/2). Contesto atleta assemblato server-side con filtro ruolo GDPR Art. 9. Cablaggio immediato in `App.tsx`.
- **Criteri di Accettazione & Collaudo:** Verifica posizionamento mobile sopra `BottomNav`, focus trap, comparsa solo in Tier 3 e isolamento `RLS-Before-LLM`. `py test_check.py` superato.

---

## MACRO-SEZIONE 12: Integration, Service Worker PWA & System Certification (Layer 9)

### [ ] TASK-043R: Audit Finale Lazy Chunks, Deep-Link & Bundle Budget
- **Dipendenze:** Richiede: Tutte le feature task Wave B/C/D (`TASK-011`..`TASK-042`, inclusi `TASK-019B`, `TASK-035B`, `TASK-038B`) **gia cablate incrementalmente** in `src/App.tsx`.
- **Regola di Integrazione Incrementale (Sostituzione Anti-Pattern Big-Bang):** L'integrazione in `src/App.tsx` e `src/components/layout/navigation-config.tsx` NON e piu rinviata a fine progetto. Ogni task di feature in Wave B, C e D include nel proprio Definition of Done il cablaggio immediato della propria rotta `React.lazy(() => import(...))` avvolta in `<Suspense fallback={<LoadingSkeleton />}>`, `<ViewStateContainer>` e `FeatureGate`.
- **Descrizione & Obiettivo Funzionale:** Audit finale di consolidamento del router modulare e del budget di bundle su `src/App.tsx`, `src/main.tsx` e `vite.config.ts`:
  - Verifica che tutte le rotte applicative (`#cockpit`, `#catalogo`, `#programmazione`, `#analisi`, `#fonti`, `#preferiti`, `#nutrizione`, `#roster`, `#calendario`, `#comunicazioni`, `#physio-rehab`, `#research-hub`, `#profilo`, `#dispositivi`, `#abbonamenti`) siano caricate tramite `React.lazy` con chunk separati `manualChunks` (`vendor-react`, `vendor-charts`, `vendor-excel`, `vendor-three`, `vendor-pdf`, `vendor-vision`);
  - Verifica protezione deep-link su evento `hashchange` (nessun accesso a `#rag`, `#research-hub` o moduli Tier 2/3 per utenti non autorizzati);
  - Verifica `0` file orfani non raggiungibili nel grafo `src/main.tsx` e rispetto del budget di caricamento iniziale su mobile.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 4), `ADR-04-librerie-e-limiti-piattaforma.md`, `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Azione 1.3).
- **File Target in `src/`:**
  - `src/App.tsx` (Audit finale mappa rotte `React.lazy` e deep-link guards)
  - `src/main.tsx` (Audit provider root ed `ErrorBoundary`)
  - `vite.config.ts` (Verifica `manualChunks` e bundle analyzer)
- **Strategia & Strumenti:** Skills: `app-navigation-integrator`, `modern-web-guidance`. Regole: 01, 02.
- **Vincoli di Sicurezza & Isolamento:** Nessun chunk pesante (`three`, `exceljs`, `pdfjs-dist`, `@mediapipe/tasks-vision`) caricato al bootstrap iniziale `#cockpit`.
- **Criteri di Accettazione & Collaudo:** `npm run build` con chunk splitting verificato; deep-link gating 100% attivo; `py test_check.py` e `npm run typecheck` superati con 0 errori.

### [ ] TASK-044: Service Worker Cache Lifecycle & Offline PWA Assets
- **Dipendenze:** Richiede: `TASK-043R`.
- **Descrizione & Obiettivo Funzionale:** Certificazione finale del Service Worker `src/sw.ts` gestito tramite `vite-plugin-pwa` (`strategies: 'injectManifest'`) per il rilascio di produzione:
  - Incremento controllato della versione cache in `src/sw.ts` (oltre `t7-workout-v129` consolidato in Fase 0) e verifica precache automatico di `self.__WB_MANIFEST` (`dist/assets/*.js`, `dist/assets/*.css` e chunk lazy);
  - **Runtime LRU Cache per asset 3D pesanti:** i modelli `.glb` di `TASK-017` non entrano in precache `CORE_ASSETS` ma usano runtime LRU cache controllata per non saturare la quota iOS Safari;
  - Verifica `if (response.ok)` prima del caching HTML, fallback controllato verso `offline.html` (privo di emoji), aggiornamento controllato su messaggio `SKIP_WAITING`, e richiesta `navigator.storage.persist()` dove supportato;
  - Validazione finale `public/manifest.json` a percorso fisso, vere icone PNG (`180x180`, `192x192`, `512x512`) e `"orientation": "any"`.
- **Riferimenti Architetturali:** Regola 01 (aggiornamento cache per rilasci), `ADR-04-librerie-e-limiti-piattaforma.md`, `00-GLOSSARIO-TERMINI-TECNICI.md#service-worker-offline-first-cache-storage-api`.
- **File Target in `src/` e `public/`:**
  - `src/sw.ts` (Cache lifecycle, `self.__WB_MANIFEST`, runtime LRU cache per `.glb` e fallback offline)
  - `vite.config.ts` e `public/manifest.json` (Configurazione `VitePWA` `injectManifest` e manifest PWA)
  - `index.html` e `offline.html` (Meta tag PWA, `theme-color: #080c16`, zero emoji)
- **Strategia & Strumenti:** Skills: `project-skill-policy`. Regole: 01.
- **Vincoli di Sicurezza & Isolamento:** Bypass del service worker su localhost in sviluppo. Nessun dato clinico GDPR Art. 9 in Cache Storage pubblica.
- **Criteri di Accettazione & Collaudo:** Test di installabilita PWA ed esecuzione offline reale (Workout Player e Study Area su `AthleteScopedStorage`) verificati in `py test_check.py`.

### [ ] TASK-045: End-to-End Metrological & Architectural Audit
- **Dipendenze:** Richiede: Tutte le task da `TASK-001` a `TASK-044` (inclusi `TASK-010B/C/D`, `TASK-019B`, `TASK-035B`, `TASK-038B` e `TASK-043R`).
- **Descrizione & Obiettivo Funzionale:** Collaudo sistemico finale di certificazione dell'intera piattaforma T7 Workout:
  - *Audit Metrologico Inviolabile:* Verifica di tutte le grandezze fisiche a schermo (Forza in N, Potenza in W, Velocità in m/s, Carico in kg, Distanza in m, Angoli in °, Tempo in s/ms);
  - *Certificazione Anti-Anomalie:* Garanzia di zero valori `NaN`, `Infinity` o `undefined` sia nei calcoli che nel DOM;
  - *Verifica Conformità ADR-01 (Thin Client) & ADR-04:* Nessun algoritmo proprietario o pesatura segreta esposta nel bundle client (`dist/assets/*.js`), `0` violazioni `npm run depcheck` (`depcruise`);
  - *Verifica Riservatezza Silos (ADR-02):* Isolamento garantito tra `silo1_consumer`, `silo1_pro`, `silo2_club_bunker` e `silo3_research`;
  - *Esecuzione Suite di Validazione:* Esecuzione integrale di `py test_check.py`, `npm run typecheck`, `npm run typecheck:tests`, `npm run depcheck` e `npm run build` con successo al 100%.
- **Riferimenti Architetturali:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (Sez. 6), `00-MASTER-EXECUTION-PLAN.md`, `metrology_ui_ux_benchmark.md`, `ADR-04-librerie-e-limiti-piattaforma.md`.
- **File Target in `src/`:**
  - Audit completo dell'intero albero `src/`, `tests/`, `dist/` e configurazioni di build.
- **Strategia & Strumenti:** Skills: `sports-science-biometrics-guard`, `client-server-ip-isolation`, `react-ts-reverse-architect`. Regole: 01, 02, 03, 04, 05, 06, 08.
- **Vincoli di Sicurezza & Isolamento:** 100% test superati, 0 errori TypeScript strict, 0 violazioni `depcruise`, 0 regressioni sul catalogo 328 esercizi, 119 patologie e 322 fonti.
- **Criteri di Accettazione & Collaudo:** Validazione con esito positivo su tutti gli step statici e tutte le suite `.test.ts` di `py test_check.py`, `npm run typecheck`, `npm run typecheck:tests` e `npm run depcheck`.

---

## LOG DI AVANZAMENTO & SPRINT TRACKING

| Data | Task ID | Descrizione Operativa | Esito Test | Commit Hash | Note di Rilascio |
| :---: | :---: | :--- | :---: | :---: | :--- |
| 2026-11-22 | **FASE 1** | Redazione Ufficiale Master Implementation Roadmap | Superato (100%) | `c9725f0` | Definizione sequenza atomica di task architetturali |
| 2026-11-22 | **TASK-001** | Core Domain Types & SI Units Expansion | Superato (100%) | `f14924d` | Implementazione types strict: tier, physics (SI), athlete, device, readiness, nutrition, index |
| 2026-11-22 | **TASK-002** | Metrological Validator & SI Guard | Superato (100%) | `d24a468` | Validatori SI, sanitizzazione hot-path, formatter ergonomico anti-jittering e test suite |
| 2026-11-22 | **TASK-003** | Offline Storage Engine & IndexedDB Wrapper | Superato (100%) | `e0a7b8e` | Storage engine 4 store, in-memory fallback, sync queue con idempotenza, zombie recovery e test |
| 2026-11-22 | **TASK-004** | Tier & RBAC Context Provider | Superato (100%) | `5f4d969` | React Context e Hook useTier per Tier 1/2/3, RBAC, GDPR Art. 9, Art. 348 c.p., silo resolution e test suite |
| 2026-11-22 | **TASK-005** | Global Athlete & Squad Context Provider | Superato (100%) | `b5e4592` | React Context e Hook useAthleteContext per Selettore Atleta/Squadra a 2-click, Tier 1 single mode e test suite |
| 2026-11-22 | **TASK-006** | Hardware & BLE Telemetry Context Provider | Superato (100%) | `b90b6d5` | React Context e Hook useBle per sensoristica BLE, Web Bluetooth API, simulatore 10 Hz e test suite |
| 2026-11-22 | **TASK-007** | Apple-Inspired Global Navigation Shell | Superato (100%) | `715347e` | Layout master glassmorphism Apple Dark Cockpit: GlobalHeader, ContextSelectorDropdown a 2-click, TierBadgeSwitcher, BleStatusPill e test suite |
| 2026-11-28 | **CONSOLIDATION** | Consolidation & Bugfix Sprint (TASK-001..007) | Superato (100%) | `faece7b` | Audit multi-agente Wave 1-3: fix UUID GATT, metrologia SI, IndexedDB/SyncQueue, RBAC/Art. 348 c.p., AthleteContext, BleContext, Shell WAI-ARIA, root wiring in App.tsx e tsconfig.test.json |
| 2026-11-28 | **TASK-008** | Adaptive Multi-Tier Navigation Bars | Superato (100%) | `27fb205` | SidebarNav desktop, BottomNav mobile touch-friendly, TierUpgradeModal WAI-ARIA, navigation-config e tests/navigation-bars.test.ts |
| 2026-11-28 | **RE-ARCHITECT** | Revisione Totale Roadmap & Benchmark Kinepose (TASK-009..045) | `[x] Completato` | `acb739c` | Refactoring totale Roadmap su 45 Task Prompt-Ready, allineamento Glossario e dossier UI/UX video biomeccanica |
| 2026-11-28 | **TASK-009** | Standard 4-State UI Infrastructure | Superato (100%) | `ae92dbc` | EmptyState (checklist interattiva), LoadingSkeleton (GPU translate3d + progressbar), ErrorFallback (exponential backoff + offline), ViewStateContainer, SW v127 e tests/ui-states.test.ts |
| 2026-11-28 | **TASK-010** | Home Dashboard & Control Room Cockpit | Superato (100%) | `95cd7e7` | ControlRoomView con ViewStateContainer, DailyWorkoutCard (kg/min/RTP), CertifiedT7CardsHistory (filtro privacy share), MicrocycleCalendarWidget, TeamHealthAlertsBanner (Tier 3 staff + ACWR > 1.50) e tests/home-control-room.test.ts |
| 2026-12-04 | **WAVE 1 (Azioni 0.1-0.2)** | Fix metrologia min2, test_check.py (328/lexer), sicurezza clinica periodization/risk, fisica SI e XSS pdf-exporter | Superato (22/22) | `8b7a0f1` | Fix useGrouping:false, runner tsx, pass selectedConditions in periodization, fix n=3 Pearson/f0/RSI/90deg, escapeHtml pdf-exporter, unit test clinici/fisici/XSS |
| 2026-12-04 | **WAVE 2 (Azioni 0.3-0.5)** | Attivazione GlobalNavigationShell + ControlRoomView, FeatureGate, BleContext, VitePWA injectManifest, icone PNG e confine API ADR-01 (TASK-010C) | Superato (24/24 + V2) | `242c2f0` | showNavigation=true su #cockpit, FeatureGate Tier 1/2/3, parseT7LactatePacket, manifest/icone PNG reali, src/services/api (Cloud/Local adapters + SyncDrainWorker) e dependency-cruiser |
| 2026-12-04 | **WAVE 3 (Azioni 0.3-0.4)** | AthleteScopedStorage, scoping viste su AthleteContext/TierContext/BleContext, PAPAnalysisView, depcruise 0 violazioni, useModalDialog WAI-ARIA e SW v129 | Superato (26/26 + V2) | `e8b0ab9` | Migrazione persistenza scoped IndexedDB, wiring completo 6 viste + PAPAnalysisView, 0 violazioni depcruise, focus trap su tutte le modali, ResizeObserver mobile e SW v129 |
| 2026-12-07 | **TASK-010B** | Auth, Sessione JWT & Role/License Production Layer | Superato (28/28) | `02f7fac` | AuthContext (TTL 900s, refresh, logout purge), useAuth, derivazione read-only TierContext in PROD, GlobalHeader session popover e tests/auth-context.test.ts |
| 2026-12-06 | **WAVE 4 (Azioni 0.3-0.4 / P-17, P-19)** | Pulizia 11 file orfani src/, 8 duplicati public/+root, 48 test legacy tests/, fix mobile 390px Analisi e SW v130 | Superato (26/26, build, depcruise 0, V2 QA) | `7dd9bd8` | Rimossi stub/hook orfani, public/css/style.css, public/sw.js, asset statici duplicati root e test legacy JS/HTML; fix overflow 390px su ManualInputForm/BryanMannZonesTable/AnalysisView; depcruise 0 violazioni; QA browser live 1280x800 e 390x844 superato (0 errori, scrollWidth <= 390px) |
| 2026-12-04 | **WAVE 5 (Fase 1 — Azioni 1.1-1.3)** | Riconciliazione Roadmap, aggiunta task 010B/C/D, 019B, 035B, 038B, 043R, ADR-04 e RECONCILIATION_PROPOSAL | Superato (Docs) | `9a30566` | Aggiornato TOC e DAG (rimosse 9 false dipendenze), create ADR-04 e RECONCILIATION_PROPOSAL.md (non applicata su rules/Miro senza autorizzazione) |
| 2026-12-07 | **TASK-010B (Hardening) & TASK-010D** | Remediation Red-Team F-01..F-10 su Auth/RBAC + Shared Cross-Cutting Primitives (UnifiedExportService, VideoTimelineCanvas, ClinicalRedFlagAlert) | Superato (29/29, build, depcruise 0) | `f6bb8ec` | AuthBoundApiProvider + retry 401, purge 4 store IDB, leaf rbac-policy (0 cicli), export sbloccato Rule 05/PDF Blob iOS-safe, stepper rVFC/goniometro/split-screen, ClinicalRedFlagAlert GDPR Art. 9 e tests/shared-primitives.test.ts |
| 2026-12-08 | **TASK-011** | Consumer Onboarding, Codice Azienda & Anamnesi Base (FLOW-1A #01 - Tier 1) | Superato (30/30, build, depcruise 0) | `6023fb9` | ConsumerOnboardingModal (useModalDialog), CompanyCodeStep (segregazione Movely HR), ParqQuestionnaireForm (MEDICAL_CAUTION + ClinicalRedFlagAlert), ClickwrapWaiverSection (GDPR Art. 6/9 + Silo 3), onboarding-client (SRV_BMR_CALC) e tests/consumer-onboarding.test.ts |
| 2026-12-08 | **TASK-012** | Pro Coach Onboarding, ATECO & Setup Fiscale Anti-Frode (FLOW-1B #07 - Tier 2) | Superato (31/31, build, depcruise 0) | `5306cde` | ProOnboardingModal (useModalDialog), FiscalVerificationForm (P.IVA/VIES, ATECO, INI-PEC OTP, Albi FNOMCEO/FNOFI/TSRM-PSTRP/FNOB, confinamento ORCID Art. 348 c.p.), CoachAthleteContractSetup (cap MAX_ATHLETES_TIER2=50 su silo1_pro), pro-onboarding-client e tests/pro-onboarding.test.ts |
| 2026-12-08 | **TASK-013** | Enterprise Bunker Onboarding, SAML/KMS & Censimento Organico RBAC (FLOW-1C #13 - Tier 3) | Superato (32/32, build, depcruise 0) | `d2f7e30` | EnterpriseOnboardingModal (KYB/SAML/FIDO2/mTLS con SIMULATED_LOCAL_PREVIEW), RosterCensusImportTable (CSV/XLSX + optInResearchWarehouse), MultiStaffRbacMatrix (segregazione ermetica EMR Art. 9), BunkerSecurityAuditView (KMS/WORM su silo2_club_bunker), enterprise-onboarding-client e tests/enterprise-onboarding.test.ts |
| 2026-12-08 | **TASK-014** | Roster Management, Cartella Clinica EMR & Semaforo RTP | Superato (33/33, build, depcruise 0) | `7daeddd` | RosterListView (FeatureGate Tier 2/3, cap MAX_ATHLETES_TIER2=50 su silo1_pro, silo2_club_bunker), RtpStatusTrafficLight (4 stati -> 3 colori), AthleteMedicalRecordDrawer (segregazione GDPR Art. 9/Art. 348 c.p.), InjuryRegisterTable (triage via apiClient), roster-emr-client, rotta lazy #roster e tests/roster-emr.test.ts |
| 2026-12-08 | **TASK-015** | Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata Staff/Atleta | Superato (34/34, build, depcruise 0) | `050691e` | InboxApprovalsPanel (badge unificato + useModalDialog), DualSignApprovalCard (doppia firma server-side 2 account distinti Medico+Coach), PrivateStaffChatView (1:1 Tier 2/3, gruppo solo Tier 3, TLS+KMS+WORM, fallback polling iOS, SyncQueueService), rotta lazy #comunicazioni e tests/communications.test.ts |
| 2026-12-08 | **TASK-016** | Calendario & Pianificazione Stagionale | Superato (35/35, build, depcruise 0) | `df840ef` | SeasonCalendarView (Mese/Settimana/Giorno, Europe/Rome & UTC), MatchDayEventBadge (MD/MD-4..MD+1), ScheduleSessionModal (useModalDialog senza HTML5 draggable), useSeasonSchedule (collisioni/privacy Tier 2, staff Tier 3, sync STORE_WORKOUT_SESSIONS), rotta lazy #calendario e tests/season-calendar.test.ts |
| 2026-12-08 | **TASK-017** | Certified 3D Exercise Viewer & Biomechanics HUD (FLOW-2A #02 - Tier 1) | Superato (36/36, build, depcruise 0) | `acff39e` | Catalogo completo 328 esercizi (296 + 32 cli_01..32 con attrezzatura normalizzata), Exercise3DViewer (WebGL nativo 360 deg + /draco/ + runtime LRU + cap iOS 8 contesti + dispose + fallback SVG 2D), MuscularHeatmapHUD, WhyAndFixSection, ExerciseBiomechanicsModal tab WAI-ARIA, debounce 250ms useExerciseCatalog, Tier 1 read-only e tests/catalog-3d-viewer.test.ts |
| 2026-12-08 | **TASK-018** | Pro Custom Video Uploader, Trimmer & AI Coach Biomechanics (FLOW-2B #08 - Tier 2) | Superato (37/37, build, depcruise 0) | `d6a5b5d` | pro-video-client (1080p, ideal 30/60fps, mp4-muxer vs Cloud Run FFmpeg, AI Coach 70% grounding 322 paper no-RAG, share 1:1 silo1_pro GDPR Art. 9 + blocco 403 broadcast), VideoEditorTrimmer (VideoTimelineCanvas), AiCoachRationaleCard (Diff), OneToOneShareModal, ProVideoUploader (#catalog-pro-video), toggle Video 1080p vs 3D e tests/pro-video-uploader.test.ts |
| 2026-12-09 | **TASK-019** | Elite Multi-Camera 4K & FEA Muscle Stress Suite (FLOW-2C #14 - Tier 3) | Superato (38/38, build, depcruise 0) | `597151b` | elite-video-fea-client (4K HLS-DRM vs max 2 stream proxy 1080p mobile, sync offset -5000..+5000 ms, FEA server-side N/MPa su silo2_club_bunker, dual-sign FIDO2 Medico+Head S&C su account distinti), MultiCamera4KPlayer, DynamicWatermarkOverlay, FeaStressVisualizer3D passivo, DualSignApprovalWorkflow, EliteVideoFeaSuiteView (#catalog-elite-4k) e tests/elite-video-fea.test.ts |
| 2026-12-09 | **TASK-020** | Base Workout Player, PR Live Tracking & Card Certificata T7 (FLOW-3A #03 - Tier 1) | Superato (39/39, build, depcruise 0) | `03492a5` | PrebuiltProgramsCatalog (5 categorie offline + razionali didattici statici zero AI/RAG + Workout Libero), WorkoutPlayerView offline-first su AthleteScopedStorage, WorkoutRestTimer epoch-based + Web Worker + AudioContext iOS, PersonalRecordDetector (tonnellaggio kg + isometrici '30s' zero NaN), ReadOnlyPdfExport (UnifiedExportService), CertifiedT7CardModal (useModalDialog + buildShareableT7Summary), wiring ProgrammingView + #workout-player in App.tsx e tests/workout-player-base.test.ts |
| 2026-12-11 | **TASK-019B** | Club Workgroups, Batch Multi-Upload & Vector Telestrator (FLOW-2C #14 - Tier 3) | Superato (41/41, build, depcruise 0) | `157b39d` | elite-club-collab-client (`silo2_club_bunker`, cap `MAX_BATCH_ATHLETES_UPLOAD = 30`, blocco GDPR Art. 9 per-clip, serializzazione/deserializzazione JSON anti-NaN separata dai fotogrammi), ClubWorkgroupsManager, BatchMultiAthleteUploader, VectorTelestratorOverlay su `VideoTimelineCanvas` (`line`/`arrow`/`angle`/`focus_zone`), integrazione a tab in EliteVideoFeaSuiteView + deep-link `#catalog-elite-collab` in App.tsx e tests/club-collab-telestrator.test.ts |
| 2026-12-11 | **TASK-021** | Anamnestic 6-Month Periodization & Triage 119 (FLOW-3B #09 - Tier 2) | Superato (41/41, build, depcruise 0) | `157b39d` | contracts.ts + anamnestic-periodization-client (`EXCLUDED`/`ADAPTED`/`AVAILABLE` anti-leak, guardia `isClinicalStaff(role)` Art. 348 c.p., DUP/BLOCK 4-24w con scarico `-40%` `DELOAD_VOLUME_FACTOR = 0.6`, AI 70% su `sources.ts` con `ragUsed: false`), UnifiedExportService (+formato `notes` .txt, Excel `protected: false`), AnamnesticTriageWizard, MacrocyclePeriodizationView, wiring ProgrammingView (`Triage 119 & Macrocicli 24w` -> lancio diretto `WorkoutPlayerView`) + deep-link `#programmazione-anamnestica` in App.tsx e tests/anamnestic-periodization.test.ts |
| 2026-12-11 | **TASK-022** | Team Microcycle MD-X, Coach Style Cloning & 52-Week Season (FLOW-3C #15 - Tier 3) | Superato (42/42, build, depcruise 0) | `fb3786f` | team-microcycle-client (`MINUTES_STARTER_THRESHOLD = 60`, congestion mode 1/2/3 gare, `buildVirtual52WeekSeason`, `syncCoachStyleCloningToBunker` su `coach_methodology_embeddings` `silo2_club_bunker` con `localVectorStoreUsed: false`, `advanceRtpPhaseWithClinicalSignoff` 6 fasi Art. 348 c.p.), TeamMicrocycleMDXView, AnnualSeasonPlanner, CoachStyleCloningCard, RtpRehabProtocolPlanner (`RtpStatusTrafficLight`), wiring ProgrammingView (`Microciclo MD-X & 52w` -> `WorkoutPlayerView`) + `#microciclo-mdx` in App.tsx e tests/team-microcycle-mdx.test.ts |
| 2026-12-12 | **TASK-023** | Readiness Section — I 6 Pilastri Metodologici (FLOW-3C #15 - Tier 3 ONLY) | Riconciliato (`002840d` + `d93ad9e`) | `002840d` / `d93ad9e` | `readiness-client` (PVT-B 355ms/100ms, 4 domini disaccoppiati, Robust Z-Score MAD 28g con fallback `1.2533*MeanAD` e `CALIBRATING_BASELINE <7`, Two-Phase Risk ADR-01), `PvtBTestModal` (`rAF + pointerdown + visibilitychange`), `DualTestingProtocolCard`, `DecoupledSubScoresChart`, `LoadModulationAdvisory`, `ReadinessDashboardView` (rotta `#readiness`/`#pvt-b` + tab in `ProgrammingView`, blocco `athlete`/`researcher`, Regola 11) |
| 2026-12-14 | **TASK-024** | Determinist Goniometer & Angle Extraction (FLOW-4A #04 - Tier 1) | Integrato su `main` | `042ecaf` | Goniometro deterministico 2D e estrazione angoli in `src/features/analysis/` |
| 2026-12-14 | **TASK-025** | AI 70% Real-Time Live Camera & T7 Wearable BLE (FLOW-4B #10 - Tier 2) | Integrato su `main` | `def39b2` | Live camera AI 70%, handshake T7 BLE e condivisione 1:1 (`pro-analysis-client`) |
| 2026-12-14 | **TASK-026** | Universal VBT & Profilo Forza-Velocità | Integrato su `main` | `6fd129b` | Parser VBT universale, `ForceVelocityProfiler` e PAP MDC |
| 2026-12-14 | **TASK-027** | Kinepose Kinematic Viewport & Sprint Gait Cockpit (FLOW-4C #16 - Tier 3) | Integrato su `main` | `e534eac` | Viewport cinematico `SplitKinematicViewport`, `SprintGaitCockpitView` e `video-biomechanics-client` |
| 2026-12-14 | **TASK-028** | Team GPS/HRV Fusion, Dual-Role Weighting & Fallback Cold Start (FLOW-4C #16 - Tier 3) | Integrato su `main` | `bd3ce1c` | `TeamLoadFusionView`, `DualRoleWeightingPanel`, `ColdStartCohortBadge` e `team-load-fusion-client` |
| 2026-12-14 | **TASK-029** | Cross-Module Baseline Bridge & Private Role-Based RAG (FLOW-4C #16 - Tier 3) | Integrato su `main` | `36f643a` | `CrossModuleBaselineBridge`, `RoleBasedRagProxyPanel`, `ConflictAlertBanner` e `role-based-rag-client` |
| 2026-12-14 | **TASK-030** | Open Access Scientific Archive (FLOW-5A #05 - Tier 1) | Integrato su `main` | `5c9ebbe` | Archivio scientifico open access, record unificato e filtro multi-facet (`SourcesView`, `SourcesFilterBar`, `PaperDetailModal`) |
| 2026-12-24 | **TASK-031** | Premium Synthesis, Commissione & In-App Offline Study Area (FLOW-5B #11 - Tier 2) | Superato (100%) | pending | `pro-sources-client`, `STORE_STUDY_NOTES` su `AthleteScopedStorage`, `useStudyArea`, `PremiumSynthesisCard`, `StudyAreaDigitalDesk`, `ScientificCommissionSubmissionModal`, cablaggio `SourcesView`/`PaperDetailModal`, `tests/sources-study-area-task031.test.ts`, SW `v146` |
