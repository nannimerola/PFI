# PFI v10 beta

La pagina pubblica è [PFI beta](https://nannimerola.github.io/PFI/beta/). La [v9 stabile](https://nannimerola.github.io/PFI/) si trova alla radice. La beta legge i dati ministeriali e le schede delle istituzioni dalla stessa base v9 e gestisce i bandi tramite il proprio file `beta/dati/bandi.json`.

## Rilevamento degli aggiornamenti

Il workflow **Controllo fonti PFI beta** gira alle 07:17 e 19:17 (Europe/Rome) e si può avviare manualmente dalla scheda Actions. Per ogni esecuzione, il riepilogo e l’artefatto riportano link nuovi o modificati, link rimossi, PDF sostituiti ed errori. Alla prima esecuzione viene creato il riferimento per i controlli successivi. Il riferimento è conservato nella cache di Actions. Se la cache scade, la prima esecuzione utile crea un nuovo riferimento.

Il monitor legge le pagine elencate in `fonti.json`; per Orizzonte Scuola segue anche i nuovi link nell’elenco regionale. Le fonti non raggiungibili vengono riportate come errori e il riferimento precedente viene conservato. Una sostituzione di PDF è rilevata solo per gli allegati raggiungibili e controllati. Per evitare carichi eccessivi il monitor controlla fino a 12 allegati per fonte, dando precedenza ai nuovi link. Se le fonti cambiano struttura o pubblicano una pagina scollegata, occorre integrare l’elenco. Le pagine di notizie servono a scoprire fonti ufficiali.

## Pubblicazione delle scadenze

Quando compare una novità, verificare l’atto e registrare solo i percorsi, le sedi e le classi di concorso cui si applica. Usare date ISO 8601 con l’offset effettivo dell’ora italiana e indicare URL ufficiale e riferimento al documento. Aggiornare `aggiornatoIl` alla data della verifica. Un commit umano al file beta avvia la pubblicazione ordinaria. Le proposte del monitor non scrivono nel file dei bandi. Il pulsante **Aggiorna bandi** rilegge questo file sia sul sito sia nell’HTML locale.
