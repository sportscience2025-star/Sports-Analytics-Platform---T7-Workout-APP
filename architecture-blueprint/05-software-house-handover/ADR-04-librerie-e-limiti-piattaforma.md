# ADR-04: Scelta Librerie Frontend, Bundle Splitting, Limiti Piattaforma (iOS Safari PWA) e Confini Server-Only

> **Stato:** Approvato per l'esecuzione delle Wave B..E (Piano di Azione 2026)  
> **Ambito:** `Sports-Analytics-Platform---T7-Workout-APP` (Thin Client React 18 + TypeScript Strict + Vite PWA)  
> **Documenti Correlati:** `CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md` (ADR-01, ADR-02, ADR-03), `IMPLEMENTATION_ROADMAP.md`, `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Sez. 3.4 e Azione 1.1)  
> **Vincolo Immediato di Riconciliazione:** **ZERO nuove installazioni `npm install` eseguite nella fase di riconciliazione corrente.** Le librerie esterne approvate in questa ADR vengono installate in modo incrementale e selettivo esclusivamente allo sblocco della rispettiva Wave (Wave B/C/D), previa verifica del bundle budget su Vite.

---

## 1. Contesto Tecnico & Baseline Attuale di `package.json`

Alla data di chiusura della Fase 0 (commit `e8b0ab9`), il file `package.json` dichiara esclusivamente **4 dipendenze runtime** e **10 dipendenze di sviluppo/build**:

- **`dependencies` attuali:**
  - `react` (`^18.3.1`) e `react-dom` (`^18.3.1`)
  - `chart.js` (`^4.4.2`) — grafici VBT, PAP, BIVA e Readiness (`@types/chart.js: ^2.9.41` in `devDependencies` risulta obsoleto rispetto ai tipi nativi di Chart.js 4 e va rimosso/allineato al primo refactoring UI analisi)
  - `exceljs` (`^4.4.0`) — generatore `.xlsx` sbloccato conforme a Regola 05
- **`devDependencies` rilevanti per build e governance:**
  - `vite` (`^5.2.11`), `@vitejs/plugin-react` (`^4.3.0`), `vite-plugin-pwa` (`^0.20.0`, configurato in modalita `injectManifest` con `src/sw.ts`)
  - `typescript` (`^5.4.5`), `tsx` (`^4.23.15`)
  - `dependency-cruiser` (`^18.6.0`) — enforcement statico del confine ADR-01 (`.dependency-cruiser.cjs`, `0` violazioni in `npm run depcheck`)

Le feature previste dalle Wave B..D (`TASK-017..042`) richiedono rendering 3D, pose estimation 2D, stepping video frame-accurate, streaming HLS, export documentali multi-formato, visualizzazione PDF e telemetria hardware. Senza vincoli espliciti, tali requisiti produrrebbero:
1. Violazioni di **ADR-01** (solver FEA, ASR Whisper, OCR, chunking clinico o `pgvector` nel browser);
2. Crash di memoria **OOM** su **iOS/iPadOS Safari PWA** (limite RAM per tab ~384 MB, limite ~8 contesti WebGL attivi, eviction cache dopo 7 giorni senza `navigator.storage.persist()`);
3. Funzionalita rotte in produzione su iOS Safari (`navigator.bluetooth` assente, `window.open`/`document.write` bloccato in modalita standalone, `VideoEncoder` / decoder 4K120Hz limitati, `requestAnimationFrame` cappato a `60Hz`).

---

## 2. Architettura di Separazione (Thin Client vs Web Worker vs Cloud Run Server)

```mermaid
flowchart LR
    subgraph CLIENT["Thin Client React 18 (Main Thread - Zero Segreti IP)"]
        UI["Viste Dark Cockpit + FeatureGate + Chart.js"]
        THREE["Three.js + Draco (dispose() su unmount, fallback SVG 2D)"]
        MEDIA["VideoTimelineCanvas (rVFC, 4-point Homography, MediaRecorder)"]
        EXPORT["UnifiedExportService (dynamic exceljs protected:false, jspdf)"]
        BLE["BleContext (Web Bluetooth + iOS Safari Fallback Banner)"]
    end

    subgraph WORKER["Web Workers Browser (Offscreen / Isolati)"]
        POSE["@mediapipe/tasks-vision (Landmark 2D ~2 KB/frame)"]
        PDFW["pdfjs-dist Worker (Lazy Single-Page + DPI Cap)"]
        TMR["WorkoutRestTimer Worker (Epoch Diff)"]
    end

    subgraph SERVER["Server Scatola Nera (Cloud Run + Envoy RBAC + Silo 1/2/3)"]
        E13["Engine 1-3: VBT/PAP, Triage 119, Z-Score MAD, GPS/HRV"]
        E4["Engine 4: ASR Whisper, OCR, pgvector VECTOR(768), RLS-Before-LLM"]
        E5["Engine 5: Export Dossier .pptx/.docx + FEA Solver (N/MPa)"]
        SEC["Auth/KYB/VIES/INI-PEC/SAML/FIDO2 + Antidoping Proxy"]
    end

    UI -->|"apiClient DTO"| E13
    MEDIA -->|"Frame Offscreen"| POSE
    POSE -->|"JSON Landmarks (NO raw 1080p60)"| E13
    UI -->|"PDF Blob Tier 2"| PDFW
    UI -->|"Audio MP4/WebM + Docs"| E4
    EXPORT -->|".pptx / Heavy Dossier"| E5
    UI -->|"SAML/VIES/Antidoping"| SEC
```

---

## 3. Matrice Decisionale Vincolante delle Librerie

Tutte le librerie pesanti approvate in questa ADR devono essere importate tramite **`dynamic import()`** o **`React.lazy`** e isolate in `vite.config.ts` tramite `build.rollupOptions.output.manualChunks` (`vendor-react`, `vendor-charts`, `vendor-excel`, `vendor-three`, `vendor-pdf`, `vendor-vision`).

| Dominio & Task | Libreria Approvata (Target Futuro) | Stato in `package.json` | Policy Browser, iOS Safari PWA & ADR-01 | Fallback Obbligatorio |
| :--- | :--- | :--- | :--- | :--- |
| **3D & FEA Viewer** (`TASK-017`, `TASK-019`) | `three`, `@types/three` + decoder Draco self-hosted in `public/draco/` (`draco_decoder.wasm`, `draco_wasm_wrapper.js`) | Non installata (target Wave B `TASK-017`) | Max ~8 contesti WebGL su iOS Safari: chiamare sempre `renderer.dispose()`, `geometry.dispose()`, `material.dispose()` allo smontaggio della modale. **Vietato** inserire mesh `.glb` nel precache `self.__WB_MANIFEST` del SW (usare solo runtime LRU cache). Per `TASK-019`, `FeaStressVisualizer3D` e esclusivamente un viewer passivo di mappe scalari (`N` o `MPa`) pre-calcolate dal server. | Diagramma anatomico vettoriale **SVG 2D multi-vista** in attesa di asset `.glb` su CDN o su evento `webglcontextlost`. |
| **Video, Pose Estimation & Streaming** (`TASK-018`, `TASK-019`, `TASK-024`, `TASK-025`, `TASK-027`) | `@mediapipe/tasks-vision` (Worker + `OffscreenCanvas`), `mp4-muxer` / `mp4box.js` (clip `< 100 MB`), `hls.js` (streaming 4K desktop) | Non installata (target Wave B/C/D) | **Vietato** inviare video raw 1080p60 a Cloud Run con target `< 45 ms`: estrarre landmark 2D on-device (`30/60fps ideal`, mai `exact: 60`) nel Worker e inviare solo JSON (~2 KB/frame). Stepping frame-accurate tramite `requestVideoFrameCallback()` (mai `video.currentTime += 1/30` su video VFR iOS). Multi-camera `TASK-019` limitato a max **2 stream simultanei** (proxy 1080p su mobile). Watermark `<canvas>` solo deterrente UI; forensic watermark vincolante lato HLS-DRM server. | **Calibrazione omografica 4-punti obbligatoria** in `TASK-027`: se assente, visualizzare `--` per `10 M TIME` e `STEP (m)`. Transcoding Cloud Run/FFmpeg per file pesanti `> 100 MB`. Filmstrip sprite generate server-side. |
| **Export Multi-Formato** (`TASK-020`, `TASK-021`, `TASK-028`, `TASK-036`, `TASK-037`, `TASK-010D`) | `exceljs` (esistente), `jspdf` (PDF binario `Blob`), `docx` (solo se confermato offline Tier 2) | `exceljs: ^4.4.0` presente; `jspdf` / `docx` non installate (target Wave A/B) | Caricare `exceljs` sempre via **`import('exceljs')` dinamico** e `manualChunks`, con assert programmatico **`protected: false`** e zero `worksheet.protect()` (Regola 05). Sostituire `window.open`/`document.write` con `jspdf` download `Blob` iOS PWA-safe. **`.pptx` e dossier multi-atleta (30 atleti) delegati esclusivamente a Cloud Run `Engine 5`** (`/api/v1/club/analysis/export-dossier`). | Se offline in Tier 2/3, accodamento richiesta export in `SyncQueueService` oppure download locale leggero `.xlsx`/`.csv`/`.pdf` senza bloccare la UI. |
| **Document Parsing & Audio** (`TASK-029`, `TASK-030`, `TASK-031`, `TASK-038`) | `pdfjs-dist` (worker self-hosted) | Non installata (target Wave C `TASK-031`) | Uso client limitato alla sola visualizzazione lazy singola pagina (con cap DPI anti-OOM) nell'Area Studio Tier 2 (`StudyAreaDigitalDesk`). **Divieto assoluto** di eseguire Whisper WASM, OCR, parsing PDF clinico o embedding `pgvector` nel client. `MediaRecorder` deve negoziare il MIME cross-platform (`audio/mp4` AAC su iOS Safari, `audio/webm` Opus su Chromium) e inviare l'audio a **Cloud Run `Engine 4`** (`POST /api/v1/club/analysis/universal-upload`). | Su documenti o note vocali offline, accodamento crittografato in `SyncQueueService` (esclusi record `CLINICAL_GDPR_ART9` non autorizzati in chiaro). |
| **Web Bluetooth & Hardware** (`TASK-006`, `TASK-025`, `TASK-040`) | Nessuna libreria npm esterna (`navigator.bluetooth` nativo + `BleContext`) | Nativo browser (gia gestito in `BleContext.tsx`) | **iOS/iPadOS Safari e iOS PWA non supportano Web Bluetooth (`navigator.bluetooth === undefined`).** Verifica dispositivi T7 in Tier 2 eseguita tramite GATT Service UUID + challenge crittografica server (`POST /api/v1/telemetry/t7-device-handshake`), mai tramite `name.includes('t7')`. Sensori Garmin, Catapult e pedane Kistler/Hawkin non usano Web Bluetooth GATT. | Su `!isBluetoothSupported` o hardware non-BLE mostrare `BlePlatformCapabilityBanner` con 2 fallback espliciti: **(1) Companion Native Bridge / Cloud API Sync**, **(2) Import manuale step-test e file CSV/XLSX**. |

---

## 4. Limiti Piattaforma Browser & iOS Safari PWA (Regole Operative Obbligatorie)

1. **Precisione Temporale & PVT-B (`TASK-023`):**
   - WebKit/Safari riduce la risoluzione di `performance.now()` a `1 ms` (mitigazione Spectre/timing) e i pannelli touch campionano a `60-120 Hz` (`8.33-16.67 ms`).
   - E vietato dichiarare o assumere "timing sub-millisecondo" nel client: usare acquisizione `requestAnimationFrame` + `pointerdown.timeStamp` a risoluzione millisecondo, associata a invalidazione automatica del test su evento `visibilitychange` (tab backgrounding).
2. **Timer & Audio in Background (`TASK-020`):**
   - `setInterval` nel main thread viene rallentato o sospeso su iOS a schermo bloccato. `WorkoutRestTimer` deve calcolare il residuo tramite `targetEndEpochMs - Date.now()` dentro Web Worker e sbloccare `AudioContext` su gesto sincrono dell'utente.
3. **Storage & Eviction (`TASK-003`, `TASK-031`):**
   - Su iOS Safari, i dati IndexedDB non persistenti possono subire eviction dopo 7 giorni di inattivita. Invocare `navigator.storage.persist()` dove disponibile, mantenere un singolo DB (`t7_workout_offline_db`) gestito da `AthleteScopedStorage`, e non salvare mai file video/PDF pesanti (`> 25 MB`) di altri utenti o payload `CLINICAL_GDPR_ART9` non autorizzati in IndexedDB.
4. **Accessibilita & Touch Ergonomics (`TASK-016`, `TASK-042`):**
   - HTML5 Drag-and-Drop (`draggable="true"`) non funziona su iOS Safari touch ed e inaccessibile da tastiera: usare `PointerEvents` e controlli modali espliciti (`ScheduleSessionModal`).
   - Su mobile `390x844`, il Floating FAB (`TASK-042`) deve applicare `bottom: calc(60px + env(safe-area-inset-bottom, 0px) + 16px)` e tutti i controlli touch devono rispettare la soglia minima `>= 44x44px`.
5. **Web Push & PWA Standalone (`TASK-015`, `TASK-044`):**
   - Le notifiche Web Push su iOS richiedono iOS `>= 16.4` **e** installazione in Home Screen (`display-mode: standalone`): prevedere sempre fallback in-app Inbox + polling controllato quando `standalone` non e attivo.

---

## 5. Confini Server-Only (Zero Implementazione Client-Side)

Le seguenti elaborazioni sono confinate al 100% nel backend Cloud Run / PostgreSQL e **non devono mai essere implementate o simulate come controllo di sicurezza nel frontend**:

1. **Solver Biomeccanico FEA (`TASK-019`):** Calcolo agli elementi finiti delle tensioni muscolari (`N` e `MPa`). Il client renderizza esclusivamente le heatmap scalari restituite dal server.
2. **Verifica Antidoping per Lotto (`TASK-038`):** Vietata qualsiasi chiamata diretta dal browser a `https://api.wetestyoutrust.com/v1/batches/{batch_id}` (CORS assente e API pubblica non garantita). Il client interroga esclusivamente il proxy server Corsia 3 su `antidoping_batch_registry` (Silo 2) con stato fail-safe `PENDING_VERIFICATION`.
3. **Autenticazione Enterprise, KYC & Fiscale (`TASK-010B`, `TASK-012`, `TASK-013`):** Flussi SAML 2.0 / Okta, mTLS X.509 (incompatibile con JS browser e instabile su iOS PWA), FIDO2 Relying Party attestation, Cloud KMS, audit log WORM, VIES UE, Agenzia Entrate, INI-PEC Two-Way OTP, verifica Albi (`FNOMCEO`, `FNOFI`, `FNOB`, `TSRM-PSTRP`), ORCID OAuth e Stripe Identity/Connect.
4. **Segregazione Dati Clinici GDPR Art. 9 & RAG (`TASK-014`, `TASK-029`, `TASK-035`, `TASK-042`):** Indici `ltree` (GiST), `tsvector` (GIN), `pgvector` (`VECTOR(768)` HNSW), `FORCE ROW LEVEL SECURITY` e pipeline `RLS-Before-LLM` vivono esclusivamente in PostgreSQL Silo 2 ed Envoy API Gateway. Il client esegue solo rendering dei DTO gia filtrati e `AthleteScopedStorage.purgeSessionStorage()` al logout/cambio ruolo.
5. **Motori Algoritmici Proprietari (`ADR-01`):** VBT OLS/quadratica/IQR/Samozino, PAP t-Student/MDC, `risk-analyzer` / Triage 119, Periodizzazione DUP/MD-X, Robust Z-Score MAD / `TwoPhaseInjuryRiskModel`, GPS/HRV coupling e Cold-Start cohort risiedono nei microservizi `Engine 1..5` dietro `T7EngineAdapter` (`0` violazioni `depcruise`).

---

## 6. Governance Operativa & Regola Zero Installazioni Immediate

- **Fase Corrente (Wave 5 Riconciliazione):** Nessuna nuova dipendenza viene aggiunta a `package.json` in questa commit. La baseline rimane invariata (`react`, `react-dom`, `chart.js`, `exceljs`).
- **Attivazione per Wave:**
  - *Wave A (`TASK-010D`):* valutare `jspdf` per `UnifiedExportService` al momento dell'implementazione di `TASK-010D`;
  - *Wave B (`TASK-017`, `TASK-020`, `TASK-036`):* installare `three`, `@types/three` + `public/draco/` per `TASK-017` e `jspdf` (se non gia aggiunto in `010D`) con `manualChunks` in `vite.config.ts`;
  - *Wave C (`TASK-018`, `TASK-021`, `TASK-025`, `TASK-031`, `TASK-037`):* installare `mp4-muxer`/`mp4box.js`, `@mediapipe/tasks-vision`, `pdfjs-dist` e `docx` (previa conferma offline Tier 2 vs `Engine 5`);
  - *Wave D (`TASK-019`, `TASK-027`):* installare `hls.js` per streaming 4K desktop.
- **Gate di Verifica ad Ogni Installazione:** `npm run typecheck`, `npm run typecheck:tests`, `npm run depcheck`, `npm run build` (verifica dimensione chunk iniziali) e `py test_check.py` devono risultare 100% positivi.
