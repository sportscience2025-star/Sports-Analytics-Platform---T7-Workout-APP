---
trigger: always_on
---

# Regola 11: Testi, Linguaggio e Impaginazione dell'Interfaccia

## Scopo
Garantire che ogni testo visibile nell'app sia chiaro, naturale, scritto in italiano corretto e privo di gergo tecnico interno, ID tecnici esposti, nomi artificiali "da AI", segnaposto o difetti di impaginazione.

## Cosa l'AI NON può fare (Divieti assoluti)
- **Nessun termine tecnico interno visibile:** è vietato mostrare all'utente parole o codici dell'architettura interna, inclusi `silo` / `silo1_*` / `silo2_*` / `silo3_*`, `partizione`, codici piano grezzi (`tier1`, `tier2`, `tier3`), nomi in `snake_case`, nomi di file o variabili, e codici di progetto (`TASK-*`, `ADR-*`, `FLOW-*`).
- **Mai mostrare ID lunghi o tecnici accanto, sopra o sotto i nomi degli atleti (incluso import Excel in Data Analisi):** è tassativamente vietato stampare nell'interfaccia UUID, ID tecnici di database, ID di sessione o codici identificativi grezzi accanto, sopra o sotto i nomi degli atleti o delle schede, sia nelle viste ordinarie sia durante l'importazione e visualizzazione di file Excel nella sezione Data Analisi.
- **Nessun nome "da AI" o metafora vuota:** vietato usare etichette artificiali come *Cockpit*, *Workout Cockpit*, *Control Room*, *Command Center* o simili per schermate, menu e sezioni. La schermata principale si chiama **Dashboard**.
- **Nessuna fonte scientifica nell'intestazione della schermata:** vietato inserire citazioni bibliografiche, autori o anni (es. *Samozino & Gonzalez-Badillo (2012-2024)*) sopra o accanto al titolo principale delle schermate.
- **Nessun badge o pallino decorativo o inspiegabile:** vietato mostrare contatori o notifiche basati su numeri finti, senza spiegazione visibile o che non spariscono mai.
- **Nessun testo segnaposto o dato incoerente:** vietato lasciare nell'interfaccia frasi provvisorie (*"in arrivo"*, *"TODO"*, *"FIXME"*, *"placeholder"*) o dati di prova contraddittori (es. ruolo *"Atleta"* abbinato a email `coach@...`).
- **Nessun italiano privo di accenti o inglese superfluo:** vietato scrivere parole italiane senza accento (*"Velocita"*, *"Modalita"*, *"Funzionalita"*, *"piu"*, *"perche"*) o introdurre termini inglesi non necessari quando esiste il termine italiano chiaro.
- **Nessun testo troncato, sovrapposto o fuori dal contenitore:** vietato lasciare etichette o badge che escono dal bordo della card, si sovrappongono ad altri elementi o generano scorrimento orizzontale indesiderato.

## Cosa l'AI DEVE fare (Obblighi operativi)
- **Usare nomi chiari e coerenti in italiano semplice:** ogni schermata, sezione e pulsante deve dichiarare in modo diretto cosa fa, usando sempre la stessa parola per lo stesso concetto in tutta l'app. L'inglese è consentito solo per termini sportivi o d'uso comune consolidato (es. *Dashboard*, *Workout*, *VBT*, *RPE*, *1RM*, *ROM*, *RTP*, *ACWR*, *HRV*, *PR*, *PVT-B*).
- **Confine pulito per le fonti scientifiche:** collocare riferimenti, autori e DOI esclusivamente in aree dedicate (icona informativa `i`, tooltip, sezione *Fonti* o pannello espandibile *Razionale scientifico*), mai nell'intestazione.
- **Badge e notifiche sempre reali e spiegati:** ogni badge o contatore visibile deve:
  1. derivare da dati reali dello stato attivo;
  2. spiegare il proprio significato al passaggio del mouse (`title` / tooltip) o al tocco;
  3. avere una condizione chiara che lo azzera o lo fa scomparire quando risolto. In caso contrario non va mostrato.
- **Italiano curato e mappatura pulita dei dati importati (Excel/sensori):** usare sempre gli accenti corretti e convertire eventuali chiavi o ID tecnici (sensori, ruoli, categorie, intestazioni di file Excel) in etichette umane leggibili prima del rendering, scartando o tenendo solo internamente gli ID tecnici senza mostrarli all'utente.
- **Impaginazione ordinata e accessibile:** mantenere pulsanti e campi allineati, spaziature coerenti, contrasto leggibile, nessun overflow su desktop (`1440 px`), tablet (`768 px`) e smartphone (`390 px`), e area di tocco minima `44×44 px` per ogni controllo interattivo.
