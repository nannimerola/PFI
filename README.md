# Ricerca posti PFI 2026/27

La pagina legge due archivi. `dati/posti.json` contiene le 3.956 righe dei posti del decreto e i riferimenti alle sedi aggregate. Per ciascuna riga conserva regione e pagina di origine. `dati/istituzioni.json` contiene le schede per istituzione e regione, con link, sedi, calendari e fonti.

## Aggiornare una scheda

1. Apri `dati/istituzioni.json` su GitHub e usa **Modifica**. Cerca il nome dell’istituzione e verifica il campo `region`.
2. Aggiorna i campi interessati. Conserva la chiave della scheda, ad esempio `universitatelematicaecampus-campania`, perché collega le schede ai risultati.
3. Per una nuova sede o un calendario, aggiungi una voce con l’anno accademico e il link alla fonte ufficiale. La voce può riguardare un percorso specifico. Le sedi delle lezioni vanno in `sediCorsi`, l'indirizzo legale in `sedeLegale`.
4. Aggiorna `verificatoIl` in formato `AAAA-MM-GG`. Salva la modifica su un ramo per esaminarla prima della pubblicazione. Per verificare in locale, esegui `node verifica-dati.mjs` nella cartella del sito.
5. Quando la modifica è pronta, integrala in `main`. Se GitHub Pages è impostato su `main` e `/ (root)`, pubblica la versione senza dover modificare il codice di ricerca.

Una voce di orario:

```json
{
  "anno": "2026/27",
  "nota": "Calendario degli insegnamenti comuni del percorso da 60 CFU.",
  "fonte": "https://www.example.org/calendario.pdf"
}
```

Utilizza `null` per un dato singolo non verificato ed elenchi vuoti per sedi o calendari senza fonti. L’anno 2025/26 viene mostrato come ciclo precedente. Verifica sempre se un orario vale per una determinata CDC o sede e specifica la limitazione nella nota.

## Nuovi posti o nuovo ciclo

Riestrai i posti dal nuovo Allegato A e confronta CDC, numero dei posti, regione e pagina con il PDF prima di sostituire `dati/posti.json`. Mantieni i legami alle schede e rivedi gli avvisi di possibile doppia occorrenza. Pubblica la nuova versione dopo aver controllato un campione di risultati.

Le modifiche pubblicate passano dai permessi di scrittura del repository. La pagina di ricerca legge i dati già pubblicati. La cronologia dei commit permette al gestore di risalire alla versione precedente.
