# PFI v10 beta

La pagina pubblica è [PFI beta](https://nannimerola.github.io/PFI/beta/). La [v9 stabile](https://nannimerola.github.io/PFI/) si trova alla radice. La beta legge i dati ministeriali e le schede delle istituzioni dalla stessa base v9 e gestisce i bandi tramite il proprio file `beta/dati/bandi.json`.

## Rilevamento degli aggiornamenti

Il workflow **Aggiornamento automatico PFI beta** gira alle 07:17 e 19:17 (Europe/Rome) e si può avviare manualmente dalla scheda Actions. Per ogni esecuzione, il riepilogo e l’artefatto riportano link nuovi o modificati, link rimossi, PDF sostituiti ed errori. Alla prima esecuzione viene creato il riferimento per i controlli successivi. Il riferimento è conservato nella cache di Actions. Se la cache scade, la prima esecuzione utile crea un nuovo riferimento.

Il monitor legge le pagine elencate in `fonti.json`; per Orizzonte Scuola segue anche i nuovi link nell’elenco regionale. Le fonti non raggiungibili vengono riportate come errori e il riferimento precedente viene conservato. Una sostituzione di PDF è rilevata solo per gli allegati raggiungibili e controllati. Per evitare carichi eccessivi il monitor controlla fino a 12 allegati per fonte, dando precedenza ai nuovi link. Se le fonti cambiano struttura o pubblicano una pagina scollegata, occorre integrare l’elenco. Le pagine di notizie servono a scoprire fonti ufficiali.

## Pubblicazione delle scadenze

Il workflow pubblica le scadenze riconosciute nelle fonti ufficiali e segnala le verifiche incomplete. Per eCampus confronta le date della pagina del ciclo con i documenti collegati e legge la Tabella A dei bandi. Le schede mostrano il bando contingentato per la coppia regione e classe con posti positivi nella tabella eCampus. Il bando per vincitori è abbinato alle classi elencate nel D.R. originario e mostra l’eventuale proroga.

Il pulsante **Cerca bandi** ricarica l’ultimo elenco pubblicato e apre i documenti ufficiali individuati. La consultazione della fonte d’ateneo avviene nel workflow agli orari indicati sopra.

## Verifica estesa

La lista comprende ora le pagine ufficiali di ulteriori atenei, con priorità Lazio, Campania, Abruzzo e Molise. I PDF sono controllati a rotazione, fino a 12 per fonte preesistente o 3 per nuova fonte, dando precedenza ai documenti non ancora verificati. L’elenco distingue bandi, proroghe/riaperture, rettifiche, graduatorie e pagine informative. Il numero di fonti senza errori e i limiti di copertura sono pubblicati nel rapporto.

Per Tor Vergata vengono confrontati pagina ufficiale e PDF, verificando le classi e la ripartizione riportata nell’art. 2 e la scadenza dell’art. 7. Eventuali incongruenze o avvisi successivi sospendono la conferma della scadenza, con rinvio alla fonte. Per alcune nuove pagine si estraggono solo termini con percorso e data non ambigui (quando l’ora manca, resta da verificare). Non si inferiscono posti residui per singola CDC. I posti ministeriali, v9 e il questionario Orienta PFI restano invariati.
