---
trigger: model_decision
description: "Attivare quando si lavora su calcoli biometrici, parsing di ID dispositivi/sensori, visualizzazione dati nell'interfaccia UI o aggiunta/indicizzazione esercizi nel database."
---

# Regola 03: Integrità Dati Biometrici, Interfaccia UI e Database Esercizi

## Scopo
Evitare che l'app mostri errori grezzi (come `"undefined"` o `"NaN"`), valori fisici assurdi o esercizi duplicati nel catalogo locale. Per i testi visibili, il divieto di esporre ID tecnici, gli accenti, i badge e l'impaginazione UI si applica la **Regola 11** (`11-testi-e-linguaggio-interfaccia.md`, sempre attiva).

## Cosa l'AI NON può fare (Divieti assoluti)
- **Mai mostrare `"undefined"` o `"NaN"` in schermata:** è vietato stampare o collegare all'interfaccia il testo `"undefined"`, `"NaN"` o risultati numerici non validati.
- **Nessun ID tecnico visibile sugli atleti o import Excel:** per il divieto di mostrare sigle interne, placeholder o ID lunghi accanto/sopra/sotto i nomi degli atleti (inclusa la sezione Data Analisi / import Excel), applicare rigorosamente la **Regola 11**.
- **Niente esercizi duplicati:** non aggiungere un nuovo esercizio nel database locale se esiste già una variante equivalente (anche con nome diverso).

## Cosa l'AI DEVE fare (Obblighi operativi)
- **Controllo di coerenza sui valori biometrici:** verificare sempre che formule e stime restituiscano valori plausibili; se un risultato è anomalo o fisicamente impossibile, applicare un ripiego (fallback) al dato grezzo o a una stima standard.
- **Validazione prima del rendering UI:** controllare che ogni calcolo complesso restituisca un valore valido prima di mostrarlo a schermo; in caso contrario applicare il fallback o nascondere il dato.
- **Parsing interno pulito degli ID di dispositivi/sensori e colonne Excel:** quando si leggono ID di dispositivi, sensori o intestazioni di import Excel, estrarre e normalizzare il nome leggibile per l'eventuale visualizzazione UI senza esporre mai l'ID tecnico grezzo all'utente (Regola 11).
- **Deduplicazione semantica degli esercizi:** prima di inserire un esercizio, controllare sia il nome sia il movimento svolto (es. *Push-up* vs *Piegamenti sulle braccia*).
- **Campi obbligatori della scheda esercizio:** garantire che ogni esercizio contenga sempre tutti i campi di indicizzazione: `id`, `name`, `primary_muscle`, `equipment`, `movement_pattern`, `difficulty`.
