# Proposta di Riconciliazione Governance, Contratti & Board Miro (Approvazione Utente)

> **Documento:** `architecture-blueprint/01-as-is-beta-audit/RECONCILIATION_PROPOSAL.md`  
> **Stato:** In attesa di approvazione esplicita dell'utente (nessuna modifica diretta applicata ai file governati dalla Regola 08 ne alla Board Miro)  
> **Origine Audit:** `MASTER_VERIFICATION_AND_ACTION_PLAN_2026.md` (Sezioni 3.3, 4 e Azione 1.2)  
> **Perimetro Proposto:**  
> 1. `.agents/rules/08-miro-architecture-blueprint.md`  
> 2. `architecture-blueprint/00-capitolato-tecnico-e-glossario/MASTER-FLOWCHART-REGISTRY.md` e Capitolati `.md`  
> 3. `architecture-blueprint/03-database-silos-and-api-contracts/api-contracts-spec.json` e Schemi Prisma (`silo1`, `silo2`, `silo3`) + tipi correlati  
> 4. Sequenza di allineamento Board Miro online (`uXjVEbo6L2o=`) ai sensi delle Regole 08 e 10

---

## 1. Proposta di Diff per `.agents/rules/08-miro-architecture-blueprint.md`

### Motivazione
La riga 52 della tabella in `.agents/rules/08-miro-architecture-blueprint.md` (Sezione 4) descrive ancora la vecchia mappa a 18 flowchart in cui la Colonna 6 ospitava `#06 Movely Desk-Care`, `#12 Physio Rehab ROM/VAS` e `#18 Medical Room Silo 3 Lake`. Tale struttura e stata superata dalla Board Miro reale e da `MASTER-FLOWCHART-REGISTRY.md` (25 flowchart: 7 Colonne Core + 4 Companion Apps `#19..#22`), dove la Colonna 6 e **Preferiti Multi-Tier**, la Colonna 7 e **Diario Nutrizione e Stile di Vita** (`#23..#25`), e i flussi `ex-#12` / `ex-#18` sono confluiti nelle nuove task `TASK-035B` e `TASK-038B`. Inoltre la Sezione 2 va allineata alla regola **Zero AI/RAG in Tier 1** e **AI 70% deterministica senza RAG vettoriale in Tier 2**.

### Diff Esatto Proposto

```diff
--- a/.agents/rules/08-miro-architecture-blueprint.md
+++ b/.agents/rules/08-miro-architecture-blueprint.md
@@ -1,6 +1,6 @@
 ---
 trigger: model_decision
-description: "Attivare quando si progetta o modifica la board Miro (uXjVEbo6L2o=), i 18 flowchart, i Piani di Abbonamento (Tier 1/2/3), la cascata Top-Down, la separazione Thin Client/Server/3 Silos DB, il Glossario o i capitolati in architecture-blueprint."
+description: "Attivare quando si progetta o modifica la board Miro (uXjVEbo6L2o=), i 25 flowchart (7 Colonne Core + 4 Companion Apps), i Piani di Abbonamento (Tier 1/2/3), la cascata Top-Down, la separazione Thin Client/Server/3 Silos DB, il Glossario o i capitolati in architecture-blueprint."
 ---
 
 # Regola 08: Architettura Prodotto, Piani di Abbonamento, Tutela IP e Board Miro
@@ -29,26 +29,39 @@
 ### 2. Vincoli invarianti dei 3 Piani di Abbonamento (RBAC & Feature Gating)
 *(I dettagli operativi dei singoli flussi risiedono nel registro master e nei rispettivi `.md` di capitolato.)*
-- **Tier 1 – Base (Consumer):** Catalogo 3D sola lettura (zero upload/editing video), Programmazione pre-confezionata (no Data Analisi, export PDF fisso), Data Analisi solo angoli principali (no AI, no RAG, no wearable), Libreria Fonti Open Access in sola lettura con filtri (no sintesi premium, no area studio, no AI).
-- **Tier 2 – Pro (Partita IVA, Coach, Fisio):** Catalogo personalizzato max 1080p, editing e condivisione 1:1 (no broadcast), Programmazione anamnestica fino a 6 mesi con multi-export e fonti scientifiche (no RAG, no Data Analisi), Data Analisi con AI ridotta (70%) + soli wearable proprietari T7 + DB Data Analisi separato dal Catalogo, Libreria Fonti con schede sintesi premium, invio proposte/tesi alla Commissione Scientifica e Area Studio Digitale in locale IndexedDB (no AI, no RAG).
+- **Tier 1 – Base (Consumer):** Zero AI e Zero RAG su tutta la fascia: Catalogo 3D sola lettura (zero upload/editing video), Programmazione pre-confezionata con testi statici offline (no Data Analisi, export PDF fisso), Data Analisi solo angoli principali (no wearable), Libreria Fonti Open Access in sola lettura con filtri (no sintesi premium, no area studio), Preferiti lineari (`user_favorites`), Diario Nutrizione base.
+- **Tier 2 – Pro (Partita IVA, Coach, Fisio, max 50 atleti su Silo 1 Pro):** Catalogo personalizzato max 1080p con AI Coach 70% deterministica su metadati (no RAG vettoriale), editing e condivisione 1:1 (no broadcast), Programmazione anamnestica fino a 6 mesi con multi-export (`xlsx` sbloccato `protected: false`, `pdf`, `docx`, Notes) e fonti scientifiche (no RAG, no Data Analisi), Data Analisi con AI ridotta (70%) + soli wearable proprietari T7 + DB Data Analisi separato dal Catalogo (`silo1_pro`), Libreria Fonti con schede sintesi premium, Commissione Scientifica e Area Studio Digitale in locale IndexedDB (no AI, no RAG), Preferiti Pro (`silo1_pro`, cartelle singolo livello e tag, no Data Analisi), Nutrizione Clinica vs Coach (Art. 348 c.p.).
 - **Tier 3 – Elite Club & Ricerca:** Sblocca i vincoli di fascia: video 4K, broadcast e analisi stress muscolare; AI alla massima potenza (100%); qualsiasi wearable/file esterno; integrazione totale Data Analisi <-> Programmazione <-> Catalogo (inclusa Readiness Section: PVT, HRV, rischio infortuni, Z-score); Libreria Fonti con AI 100% (sintesi/traduzione), indicatori CEBM/JCR, Bollettino Settimanale per sport, Chatbot documentale 24/7 in Area Studio e sincronizzazione 1-Click con il Bunker RAG (Silo 2 KMS); Preferiti Enterprise (`ltree`, `tsvector`, `pgvector` `VECTOR(768)`, Team Pinning e `FORCE ROW LEVEL SECURITY` server-side); Nutrizione Dinamica EA/REDs; Bunker KMS e Research Hub (Silo 3 solo opt-in).
 
 ### 3. Cascata Funzionale Top-Down (Riga 1 -> Riga 2 -> Riga 3 su Miro)
@@ -40,15 +53,27 @@
-### 4. Mappa delle 6 Zone Miro & Tabella Unificata dei 18 Flowchart (Zona 4)
-Le 6 Zone da sinistra a destra sulla board: **Zona 0** (Living Glossary), **Zona 1** (Contesto, Tiers & ADR), **Zona 2** (Architettura C4), **Zona 3** (Navigazione Apple & Event Storming), **Zona 4** (18 Flowchart a 4 Swimlanes, standard grafici in Regola 10), **Zona 5** (Database ERD & Roadmap).
+### 4. Mappa delle 6 Zone Miro & Tabella Unificata dei 25 Flowchart (Zona 4: 7 Colonne Core + 4 Companion Apps)
+Le 6 Zone da sinistra a destra sulla board: **Zona 0** (Living Glossary), **Zona 1** (Contesto, Tiers & ADR), **Zona 2** (Architettura C4), **Zona 3** (Navigazione Apple & Event Storming), **Zona 4** (25 Flowchart a 4 Swimlanes, standard grafici in Regola 10), **Zona 5** (Database ERD & Roadmap).
 
 Inventario completo (ID Miro, coordinate X/Y, `.mmd` e `.md`) nel registro unico: [MASTER-FLOWCHART-REGISTRY.md](../../architecture-blueprint/00-capitolato-tecnico-e-glossario/MASTER-FLOWCHART-REGISTRY.md).
 
 | Colonna Funzionale (Zona 4) | Tier 1 (Consumer) | Tier 2 (Pro P.IVA, max 50, Silo 1 Pro) | Tier 3 (Elite Club, Silo 2 KMS / Silo 3) |
 | :--- | :--- | :--- | :--- |
 | **Col 1: Identity & Anti-Frode** | #01 `FLOW-1A` Onboarding WebAuthn & PAR-Q+ Caution | #07 `FLOW-1B` Fiscale P.IVA/VIES & Albi | #13 `FLOW-1C` Bunker KMS, KYB & Censimento RBAC |
 | **Col 2: Catalogo Esercizi & CV** | #02 `FLOW-2A` Catalogo 328 3D & Avatar | #08 `FLOW-2B` Video 1080p, Speed & AI 70% Metadati (NO RAG) | #14 `FLOW-2C` Multi-Cam 4K, Workgroups, Telestrator & FEA Viewer |
 | **Col 3: Programmazione & Readiness** | #03 `FLOW-3A` Schede Base Offline (Zero AI) & PDF | #09 `FLOW-3B` Anamnesi 6M, Triage 119 & Fonti | #15 `FLOW-3C` Piano Annuale RAG & Readiness Section (PVT-B/MAD) |
 | **Col 4: Data Analisi** | #04 `FLOW-4A` Angoli Principali NO AI | #10 `FLOW-4B` AI 70% Landmark, DB Separato & Wearable T7 | #16 `FLOW-4C` AI 100%, Kinepose, Any-Device & Role-Based RAG |
 | **Col 5: Libreria Fonti** | #05 `FLOW-5A` Open Access & Read-Only | #11 `FLOW-5B` Sintesi Premium, Area Studio Locale & Commissione | #17 `FLOW-5C` AI Studio, Chatbot, Bollettino & RAG Sync (768d) |
-| **Col 6: Rehab ROM & Desk-Care** | #06 `FLOW-6A` Movely Desk-Care | #12 `FLOW-6B` Physio Rehab ROM/VAS | #18 `FLOW-6C` Medical Room Silo 3 Lake |
+| **Col 6: Preferiti Multi-Tier** | #06 `FLOW-6A` Preferiti Lineari (`user_favorites`) | #12 `FLOW-6B` Cartelle Singolo Livello, Tag & Template (`Silo 1 Pro`) | #18 `FLOW-6C` Team Pinning, `ltree`, Ibrida AI & RLS Server-Side |
+| **Col 7: Diario Nutrizione** | #23 `FLOW-NUT-1A` Misure, BMR, Sweat Rate & Guide AIS | #24 `FLOW-NUT-2B` Nutrizione Clinica vs Coach (Art. 348) & BIVA | #25 `FLOW-NUT-3C` Nutrizione Dinamica EA/REDs & Antidoping Proxy |
+
+| Area Companion Apps (Zona 4 Estesa) | Flusso & Tier | Modulo Funzionale | Silo & Vincolo Chiave |
+| :--- | :--- | :--- | :--- |
+| **Movely Workplace** | #19 `FLOW-M1` (Bridge Tier 1+) | Ergonomia, Mini-Triage & Smart Clinic | `Silo 1` / K-Anonymity ($k \ge 5$), zero payload Art. 9 verso HR |
+| **Together Social B2C** | #20 `FLOW-TS1` (Tier 1+) | Shorts, AI Gatekeeper, Gym Bro & Token Cavia | `Silo 1` / Bridge Card Certificata T7 (`#03`) |
+| **Together Pro Marketplace** | #21 `FLOW-TS2` (Tier 2+) | Verifica P.IVA / ORCID accademico, Stanze & VIP Inbox | `Silo 1 Pro` / Zero scambio EMR |
+| **Together Elite Lounges** | #22 `FLOW-TS3` (Tier 3) | Ghost Mode, Lounges E2EE, Booking Lab & Recruiting | `Silo 1 Elite` / Isolato da `Silo 2 KMS` |
+
+> **Nota Moduli Parcheggiati ex Colonna 6:** I workflow clinici precedentemente collocati in `#12` (*Physio Rehab ROM/VAS & `cli_01..32`*) e `#18` (*Research Hub M10 & Opt-In GDPR ETL Silo 3*) restano tracciati nel piano esecutivo come `TASK-035B` e `TASK-038B` con partizionamento rispettivamente su `Silo 1 Pro / Silo 2` e `Silo 3`.
```

---

## 2. Proposta di Riconciliazione per `MASTER-FLOWCHART-REGISTRY.md` e Capitolati `.md`

La tabella seguente riepiloga tutte le correzioni testuali e di contratto da applicare in blocco ai file in `architecture-blueprint/00-capitolato-tecnico-e-glossario/` e `architecture-blueprint/05-software-house-handover/CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md`:

| Documento & Riga | Stato Attuale (Drift Verificato) | Modifica Esatta Proposta |
| :--- | :--- | :--- |
| **`MASTER-FLOWCHART-REGISTRY.md:64`** | *"supporto AI (Multimodal RAG 322 paper)"* in `#08 FLOW-2B` (Tier 2) | Sostituire con: *"AI Coach 70% server-side con grounding deterministico sui metadati dei 322 paper (NO RAG vettoriale in Tier 2)"*. |
| **`MASTER-FLOWCHART-REGISTRY.md:66`** | *"Gestione preferiti Pro (`pro_favorites` su Silo 2)"* in `#08 FLOW-2B` | Correggere in: *"Gestione preferiti Pro (`pro_favorites` su **Silo 1 Pro**)"* (in conformita a riga 246 e Regola 08). |
| **`MASTER-FLOWCHART-REGISTRY.md:94`** & **`03-software-1-flow-3a-workout-player.md`** (`righe 30,43,53,77,104,133,221`) | *"Spiegazioni AI generiche su obiettivo e utilita"* / `AI Generic Summarizer` in `#03 FLOW-3A` (Tier 1) | Stabilire ufficialmente **Zero AI / Zero RAG in Tier 1**: i box informativi dei programmi pre-confezionati utilizzano testi didattici statici pre-redatti inclusi nei preset JSON offline. |
| **`07-software-2-flow-1b-pro-onboarding.md:22`** | Dichiara *"portafoglio clienti illimitato"* e cita Albo `ONB` / `ORCID` per abilitazioni | Uniformare a **`MAX_ATHLETES_TIER2 = 50` su `Silo 1 Pro`** (`MAX_ATHLETES_TIER2` in `src/types/tier.ts`), sostituire `ONB` con **`FNOB`**, aggiungere **`FNOMCEO`**, distinguere **`FNOFI`** vs **`TSRM-PSTRP`**, e confinare **`ORCID ID`** alla sola ricerca accademica non clinica (Art. 348 c.p.). |
| **`08-software-2-flow-2b-coach-hub.md`** | Cita *"RAG 70% su 322 paper"* e soli formati `MP4/WebM` | Allineare ad **AI Coach 70% su metadati (NO RAG vettoriale)** e supportare `.mp4`, `.mov`, `.webm` con `baseExerciseId?` per toggle 3D. |
| **`10-software-2-flow-4b-vbt-pap-biomechanics.md:184-192, 219`** | Riga `219` suggerisce auto-selezione del primo atleta su `403 ERR_BROADCAST_FORBIDDEN`; stima lattato | Eliminare il fallback auto-selettivo su `403` (grave violazione GDPR Art. 9: bloccare invio con errore esplicito) e vincolare stima lattato a campioni reali `{ step, externalLoad, hrBpm, bloodLactateMmolL }` (o warning esplicito di proxy FC non calibrato). |
| **`05-...md`, `11-...md`, `17-...md`** (Capitolati Col 5) | Filename slug legacy (`together-social-b2c`, `together-pro-business`, `tactical-video-cv`) | Aggiungere nota di governance nell'intestazione dei 3 file attestante che gli slug fisici restano invariati per continuita referenziale storica mentre il dominio funzionale canonico e **Colonna 5: Libreria Fonti (`FLOW-5A/5B/5C`)**. |
| **`17-software-3-flow-5c-tactical-video-cv.md:111-112`** vs **`18-...md:139-148`** | `17-...md` usa `vector(1536)` (`t7-biomedical-embed-1536`) mentre `18-...md` usa `VECTOR(768)` (`gemini-embedding-2`) | **Standardizzazione Unica a `VECTOR(768)` (`gemini-embedding-2` + indice `HNSW`)** in `17-...md`, `18-...md` e negli schemi SQL/Prisma Silo 2 per evitare migrazioni incompatibili. |
| **`18-software-3-flow-6c-medical-room-research-silo3.md:178-241`** | Limita le policy `CLINICAL_GDPR_ART9` a `R4_TEAM_DOCTOR` e `R3_TEAM_PHYSIO` | Estendere le policy RLS cliniche ai ruoli nutrizionali sanitari abilitati (`NUTRITIONIST` / `DIETITIAN` / `SPORTS_DOCTOR` con licenza clinica). |
| **`23-software-1-flow-nut-1a-consumer-nutrition.md:263`** | `CHECK` SQL su `dietary_pattern` esclude `'pescatarian'` presente in `src/types/nutrition.ts:52` | Aggiungere `'pescatarian'` al `CHECK` SQL del capitolato `#23` e dello schema Silo 1 (`omnivorous`, `vegetarian`, `vegan`, `pescatarian`). |
| **`24-software-2-flow-nut-2b-pro-nutrition.md:60`** vs **`src/types/nutrition.ts:19`** | `#24` blocca `> 200 mg` dopo le `17:00`, mentre `nutrition.ts` impone `CAFFEINE_CURFEW_HOUR_24H = 16` | Adottare regola unificata: blocco rigoroso dopo le ore **`16:00`** per dosi `> 200 mg` (e avviso cautela `> 0 mg` post `16:00`), con integrazione esplicita dei coefficienti Piccoli BIVA. |
| **`25-software-3-flow-nut-3c-elite-nutrition.md:141, 324`** | Chiama direttamente `https://api.wetestyoutrust.com/v1/batches/{batch_id}` dal flusso client | Sostituire con **proxy server-side Corsia 3** su `antidoping_batch_registry` Silo 2 e stato fail-safe `PENDING_VERIFICATION`. |
| **`CAPITOLATO_TECNICO_SOFTWARE_HOUSE.md:43-49`** | Cita `296` esercizi base (+ `32` `cli`), `ImpactCalculator` (cutoff binari), `12-16` settimane | Aggiornare a **`328` esercizi certificati**, `RiskAnalyzer` / `Engine 2` con **classificatore ternario (`EXCLUDED | ADAPTED | AVAILABLE`)**, e periodizzazione **`4-24` settimane** (Tier 2) / **`52` settimane** (Tier 3). |

---

## 3. Proposta di Riconciliazione per `api-contracts-spec.json`, Schemi Prisma (`silo1`, `silo2`, `silo3`) e Tipi Correlati

### 3.1 Tabella Canonica di Mapping Ruoli (4 Layer)

Oggi `src/types/tier.ts` (`11` ruoli), `schema-prisma-silo1-social.prisma` (`5` enum), `schema-prisma-silo2-bunkers.prisma` (`6` enum) e i Capitolati (`R1..R5`) divergono. Si propone il seguente mapping 1:1 vincolante:

| Codice Capitolati | `src/types/tier.ts` (`UserRole`) | `schema-prisma-silo1-social.prisma` (`UserRole`) | `schema-prisma-silo2-bunkers.prisma` (`ClubStaffRole`) | Accesso Clinico GDPR Art. 9 (`isClinicalStaff`) | Albo / Licenza Richiesta (`registryType`) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `R1_ATHLETE` | `athlete` | `ATHLETE_BASE` | *(Modello `ClubAthlete`, non `ClubStaff`)* | Solo propri dati | Nessuno |
| `R2_COACH` / `SC` | `head_coach`, `sc_coach` | `COACH_FREELANCE` | `HEAD_COACH`, `STRENGTH_CONDITIONING_HEAD` | NO (solo Semaforo RTP) | Patentino / Laurea (no atti sanitari) |
| `R3_PHYSIO` | `physiotherapist` | `PHYSIO_FREELANCE` | `CLUB_PHYSIOTHERAPIST` | SI | `FNOFI` |
| `R4_DOCTOR` | `team_doctor`, `sports_doctor` | `DOCTOR_FREELANCE` *(Nuovo)* | `CLUB_DOCTOR` | SI | `FNOMCEO` |
| `R3_NUTRITION` | `clinical_nutritionist` | `NUTRITIONIST` | `NUTRITIONIST` *(Nuovo)* | SI | `FNOB` |
| `R3_DIETITIAN` | `dietitian` | `DIETITIAN` *(Nuovo)* | `DIETITIAN` *(Nuovo)* | SI | `TSRM_PSTRP` |
| `R5_ANALYST` | `match_analyst` | `ANALYST_FREELANCE` *(Nuovo)* | `TACTICAL_MATCH_ANALYST`, `DATA_SCIENTIST` | NO | Nessuno |
| `R5_RESEARCHER` | `researcher` | `RESEARCHER` *(Nuovo)* | `DATA_SCIENTIST` *(solo Silo 3 opt-in)* | NO (zero PII) | `ORCID` (solo ricerca) |
| `ADMIN` | `admin` | `SUPERADMIN` | `ADMIN` *(Nuovo)* | NO (salvo doppio ruolo clinico) | Nessuno |

Aggiungere in `Profile` (Silo 1) e `ClubStaff` (Silo 2) i campi tipizzati:
- `registryType ProfessionalRegistryType?` (`FNOFI | TSRM_PSTRP | FNOB | FNOMCEO | NONE`)
- `alboNumber String?`
- `orcidId String?` (solo uso accademico non clinico)

### 3.2 Tabella Canonica di Mapping `TacticalRole` (EN <-> IT)

Per eliminare la frattura tra `src/types/athlete.ts:22-31` (`full_back`, `winger`) e `schema-prisma-silo2-bunkers.prisma:81-82` / `api-contracts-spec.json` (`TERZINO_FLUIDIFICANTE`, `ALA_ATTACCO`), introdurre un mapper canonico bidirezionale condiviso tra OpenAPI e `src/types/athlete.ts`:

| `src/types/athlete.ts` (`TacticalRole`) | Codice Canonico Prisma / OpenAPI (`TacticalRoleCode`) |
| :--- | :--- |
| `goalkeeper` | `PORTIERE` |
| `center_back` | `DIFENSORE_CENTRALE` |
| `full_back` | `TERZINO_FLUIDIFICANTE` |
| `defensive_midfielder` | `MEDIANO_INTERDIZIONE` |
| `central_midfielder` | `CENTROCAMPISTA_BOX_TO_BOX` |
| `attacking_midfielder` | `TREQUARTISTA` |
| `winger` | `ALA_ATTACCO` |
| `striker` | `ATTACCANTE_CENTRALE` |
| `generic_athlete` | `ATLETA_GENERICO` |

### 3.3 Allineamenti Tipi TypeScript (`src/types/readiness.ts` e `src/services/storage/types.ts`)

1. **`src/types/readiness.ts`:**
   - Riallineare `DecoupledSubScores` ai **4 domini indipendenti ufficiali** di `FLOW-3C` (`physiologicalScore`, `neurocognitiveScore`, `neuromuscularScore`, `loadToleranceScore`) rimuovendo la suddivisione a 5 campi (`sleepScore`, `hrvRmssdScore`, `subjectiveWellnessScore`).
   - Rimuovere in `InjuryRiskEvaluation` (riga 74) il commento residuo `AI Rationale limitata (es. 70%)` su un modulo esclusivo Tier 3 (`100%`).
2. **`src/services/storage/types.ts`:**
   - Estendere `FavoriteItemType` (riga 87) aggiungendo `'program_template' | 'local_study_note'` per supportare `TASK-034` (`FLOW-6B`).

### 3.4 Nuovi Modelli Proposti negli Schemi Prisma

#### A. `schema-prisma-silo1-social.prisma` (Silo 1 Consumer + Silo 1 Pro)
Aggiungere l'enum `ProfessionalRegistryType` (`FNOFI`, `TSRM_PSTRP`, `FNOB`, `FNOMCEO`, `NONE`), estendere `UserRole` (`DOCTOR_FREELANCE`, `DIETITIAN`, `ANALYST_FREELANCE`, `RESEARCHER`), aggiungere `siloPartition` (`SILO1_CONSUMER | SILO1_PRO`) e introdurre i seguenti modelli mancanti:
- `ProProfile` (`@@map("pro_profiles")`) + `ComplianceDossier` (`@@map("compliance_dossiers")`: `vatNumber`, `atecoCode`, `iniPecVerified`, `stripeIdentityStatus`, `rcPolicyNumber`, `registryType`, `alboNumber`, `maxAthletesLimit @default(50)`, `status PRO_SANDBOX | VERIFIED`)
- `ProAthleteRoster` (`@@map("pro_athlete_roster")`: vincolo applicativo/DB `<= 50` atleti per coach su `silo1_pro`) e `ProMedicalRecord` (`@@map("pro_medical_records")` per fisioterapisti/medici/nutrizionisti Tier 2)
- `UserFavorite` (`@@map("user_favorites")`) per Tier 1 (`#06`)
- `ProFavoriteFolder` (`@@map("pro_favorite_folders")`, singolo livello), `ProFavoriteTag` (`@@map("pro_favorite_tags")`), `ProFavoritePointer` (`@@map("pro_favorite_pointers")`, con constraint `targetType != 'DATA_ANALYSIS'`) per Tier 2 (`#12`)
- `PremiumStudySummary` (`@@map("premium_study_summaries")`), `CommunityResearchSubmission` (`@@map("community_research_submissions")`), `StudyNoteMetadata` (`@@map("study_notes")`) per Colonna 5 (`#11`)
- `UserBodyMeasurement` (`@@map("user_body_measurements")`, con `sex`, `ageYears`), `SweatRateLog` (`@@map("sweat_rate_logs")`) per Colonna 7 Tier 1 (`#23`)
- `ClientNutritionAnamnesis` (`@@map("client_nutrition_anamnesis")`), `ClientBodyCompositionBia` (`@@map("client_body_composition_bia")`, con `resistanceOhms`, `reactanceOhms`, `phaseAngleDeg`, `skinfoldProtocol`) per Colonna 7 Tier 2 (`#24`)

#### B. `schema-prisma-silo2-bunkers.prisma` (Silo 2 Club Bunkers — `VECTOR(768)` + `FORCE ROW LEVEL SECURITY`)
Estendere `ClubStaffRole` con `NUTRITIONIST`, `DIETITIAN`, `ADMIN`, aggiungere `registryType`/`alboNumber` su `ClubStaff`, e introdurre i seguenti modelli mancanti:
- `ClubFavoriteTree` (`@@map("club_favorite_trees")`, campo `ltreePath Unsupported("ltree")` con indice GiST)
- `ClubFavoriteItem` (`@@map("club_favorite_items")`, `sensitivityClass`, `isPinned`, `searchVector Unsupported("tsvector")` GIN + policy PostgreSQL `FORCE ROW LEVEL SECURITY`)
- `ClubFavoriteEmbedding` (`@@map("club_favorite_embeddings")`, `embedding Unsupported("vector(768)")` con indice HNSW `gemini-embedding-2`)
- `TeamScientificRag` (`@@map("team_scientific_rag")`, `embedding Unsupported("vector(768)")` HNSW, `confidentialityLevel`, `coachStyleProfile`) e `WeeklyScientificBulletin` (`@@map("weekly_scientific_bulletins")`)
- `ClubConflictRule` (`@@map("club_conflict_rules")`: regole deterministiche validate dal medico per `ConflictAlertBanner`)
- `AthleteClinicalNutritionVault` (`@@map("athlete_clinical_nutrition_vault")`, protetto da RLS clinico), `AthleteEnergyAvailabilityTimeseries` (`@@map("athlete_energy_availability_timeseries")`, rolling 3d/7d), `AthleteDexaBiaRecord` (`@@map("athlete_dexa_bia_records")`), `AntidopingBatchRegistry` (`@@map("antidoping_batch_registry")`, stato `VERIFIED | FLAGGED | PENDING_VERIFICATION`), `ClinicalRedFlagsOverrideLog` (`@@map("clinical_red_flags_override_log")`)

#### C. `schema-prisma-silo3-research.prisma` (Silo 3 Research Warehouse)
- Aggiungere `OptInConsentAuditLog` (`@@map("opt_in_consent_audit_logs")`) per tracciare in modo immutabile concessione e revoca del consenso `optInResearchWarehouse` prima dell'esecuzione della pipeline ETL HMAC-SHA256.

### 3.5 Nuovi Endpoint OpenAPI da Censire in `api-contracts-spec.json`

Attualmente `api-contracts-spec.json` censisce soltanto `9` path (`/vbt/calculate-profile`, `/clinical/triage-impact`, `/team/z-score-microcycle`, `/programming/generate-macrocycle`, `/video/analyze-biomechanics`, `/export/excel-unlocked`, `/auth/register`, `/auth/login`, `/auth/club-invite`). Vanno aggiunti ed estesi:

| Area Funzionale | Metodo & Path (`/api/v1/...`) | Note di Contratto & Sicurezza |
| :--- | :--- | :--- |
| **Onboarding & KYB/KYC** | `POST /pro/onboarding/verify`, `POST /enterprise/kyb-verify`, `POST /pro/share/athlete-1to1` | Verifica VIES/INI-PEC/Albi/Stripe lato BFF; KYB REA/UBO; blocco `403` se destinatari `> 1` in Tier 2. |
| **Goniometria & Live Cam** | `POST /analysis/angles-calculate`, `POST /pro/analysis/live-session`, `POST /pro/analysis/wearable-t7/lactate`, `POST /telemetry/t7-device-handshake` | Calcolo angoli deterministico; sessioni AI 70% su landmark JSON; step lattato capillare; challenge GATT proprietaria T7. |
| **VBT & PAP (M05)** | Estensione `POST /vbt/calculate-profile` (`regressionModel`, `outliers[]`, `mannZones[]`, `bodyMassKg`) + `POST /pap/analyze-potentiation` | Allineamento 1:1 con `src/services/api/contracts.ts` (`ENDPOINT_PAP_ANALYZE`). |
| **Video Kinepose & FEA** | Estensione `POST /video/analyze-biomechanics` (`frames[]`, `events[]`, `gctMs`, `flightMs`, `stepLengthM`, `tenMeterTimeS`, `sprintProfile`, `strideWaveformRL[]`, `homographyCalibrated`) + `POST /club/catalog/fea-stress` | Payload asincrono GPU; `--` lato client se `homographyCalibrated === false`; FEA scalare in `N`/`MPa` calcolato server-side. |
| **RAG Enclave & Export** | `POST /club/analysis/universal-upload`, `POST /club/rag/query-and-verify`, `POST /club/rag/verify-workout-plan`, `POST /club/analysis/export-dossier` | Ingestion `Engine 4` (audio/PDF/OCR); `RLS-Before-LLM` (`VECTOR(768)`); `Engine 5` per `.pptx`/`.docx` pesanti. |
| **Sources & Favorites** | `GET /sources`, `POST /pro/sources/commission-submit`, `POST /club/sources/rag-sync`, `GET/POST /favorites`, `GET/POST /pro/favorites/*`, `POST /pro/favorites/templates/{id}/clone`, `GET/POST /club/favorites/*` | Separazione `silo1_consumer`, `silo1_pro` (deny `DATA_ANALYSIS_*`) e `silo2_club_bunker` (`ltree` + `FORCE ROW LEVEL SECURITY`). |
| **Nutrizione & Antidoping** | `GET/POST /nutrition/*`, `GET/POST /nutrition/pro/*`, `POST /nutrition/elite/doping-batch-verify`, `POST /nutrition/elite/red-flag-override` | Proxy antidoping `antidoping_batch_registry` (`PENDING_VERIFICATION`); stripping `gram_weights` per non clinici (Art. 348 c.p.). |
| **Profilo, SSO, Billing & Chat** | `GET/PATCH /profile`, `GET/POST /health-dossier`, `POST /sso/bridge-token`, `GET/POST /subscriptions/*`, `GET/POST /research/cohorts`, `GET/SSE /club/chatbot/stream` | Switcher 3-in-1 senza leak Art. 9 verso Movely HR; Stripe & `BudgetConfig`; streaming SSE condiviso (`TASK-032`/`038`/`042`). |

---

## 4. Sequenza di Allineamento Board Miro Online (`uXjVEbo6L2o=`) ai sensi delle Regole 08 e 10

Dopo l'approvazione di questo documento da parte dell'utente, eseguire in ordine rigoroso la sequenza prescritta dalla Regola 08 (Sez. 5) e dalla Regola 10:

1. **Aggiornamento Board Miro Online (`uXjVEbo6L2o=`):**
   - **Zona 0 (Living Glossary):** aggiungere o aggiornare le schede per `MEDICAL_CAUTION`, `FNOB / FNOMCEO / FNOFI / TSRM-PSTRP`, `ORCID (Solo Accademico)`, `RLS-Before-LLM`, `Omografia 4-Punti`, `PENDING_VERIFICATION Antidoping` e `ADR-04`.
   - **Zona 1 (Contesto, Tiers & ADR):** inserire la scheda riepilogativa di **ADR-04** (librerie, limiti iOS Safari PWA, confini server-only) e aggiornare le note vincolanti di Tier 1 (Zero AI/RAG) e Tier 2 (cap `50` atleti su `Silo 1 Pro`, zero RAG vettoriale).
   - **Zona 4 (Flowchart a 4 Swimlanes):**
     - `#03 FLOW-3A`: sostituire il nodo `AI Generic Summarizer` con `Static Preset Rationale (Offline, Zero AI)`.
     - `#07 FLOW-1B`: aggiornare il tetto a `MAX 50 Atleti (Silo 1 Pro)` e gli Albi (`FNOMCEO`, `FNOFI`, `FNOB`, `TSRM-PSTRP`, `ORCID solo ricerca`).
     - `#08 FLOW-2B`: sostituire `RAG 322 Paper` con `AI Coach 70% Metadati (NO RAG)`.
     - `#10 FLOW-4B`: rimuovere la transizione automatica al primo atleta su `403 ERR_BROADCAST_FORBIDDEN`; aggiungere il nodo `Step Test Lattato Reale / Warning Proxy FC`.
     - `#12 FLOW-6B`: correggere il riferimento DB da `Silo 2` a `Silo 1 Pro`.
     - `#17 FLOW-5C` & `#18 FLOW-6C`: uniformare l'etichetta vettoriale a `pgvector VECTOR(768) HNSW` e includere ruoli nutrizionali sanitari nelle policy RLS.
     - `#25 FLOW-NUT-3C`: sostituire la chiamata diretta `wetestyoutrust.com` con `Corsia 3 Antidoping Proxy -> Silo 2 Registry`.
   - **Zona 5 (Database ERD & Roadmap):** aggiungere i nuovi modelli Silo 1 (`silo1_pro` / Preferiti / Nutrizione), Silo 2 (`VECTOR(768)`, Preferiti `ltree`, Nutrizione EA/Antidoping) e sostituire la vecchia sequenza lineare a 12 livelli con il **nuovo grafo a 5 Wave (`Wave A -> Wave E`)** e le task `TASK-010B/C/D`, `019B`, `035B`, `038B`, `043R`.
2. **Aggiornamento Sorgenti `.mmd` Locali:** sincronizzare i rispettivi file in `architecture-blueprint/02-miro-zones-and-swimlanes/` verificando 0 errori di sintassi Mermaid (`npm run build:diagrams` / `mmdc`).
3. **Applicazione Diff Governati:** applicare le patch approvate a `.agents/rules/08-miro-architecture-blueprint.md`, `MASTER-FLOWCHART-REGISTRY.md`, Capitolati `.md`, `api-contracts-spec.json`, Schemi Prisma (`silo1`, `silo2`, `silo3`) e `00-GLOSSARIO-TERMINI-TECNICI.md`.
4. **Verifica Cascata Top-Down & Validazione Finale:** verificare che ogni modifica Tier 1 -> Tier 2 -> Tier 3 sia coerente e lanciare `py test_check.py`, `npm run typecheck`, `npm run typecheck:tests` e `npm run depcheck`.
