"""Publish official documents and deadlines that can be read unambiguously."""
import argparse
import http.client
from html import unescape
from datetime import datetime
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from controlla import read_url, ROOT

ROME = ZoneInfo("Europe/Rome")
CYCLE = re.compile(r"2026\s*[/_–-]\s*(?:2027|27)|\b26[/_-]27\b|20262027", re.I)
PFI = re.compile(r"abilitant|formazione\s+(?:iniziale|insegnanti)|\bpfi\b|(?:30|36|60)\s*cf[ua]", re.I)
NOTICE = re.compile(r"\b(?:band[oi]|rettific\w*|prorog\w*|avvis[oi]|allegat[oi]|decret[oi]|riapertur\w*|graduatori\w*|scorriment\w*)\b", re.I)
OFFICIAL_HOSTS = ("mur.gov.it", "uniroma2.it", "uniroma1.it", "unilink.it", "unicamillus.org", "uniecampus.it", "uniroma3.it", "unimol.it", "unich.it", "unina.it", "unior.it", "unicam.it", "unipr.it", "unisi.it", "unifg.it", "unimo.it", "unipegaso.it", "unifi.it", "unitus.it")
TV_NAME = "Tor Vergata · Bando PFI 60/30 2026/27"
TV_PAGE = "https://teachinglearningcenter.uniroma2.it/bando-di-ammissione-ai-percorsi-di-formazione-iniziale-a-a-2026-2027/"
TV_ID = "universitadeglistudidiromatorvergata"
ECAMPUS_NAME = 'eCampus · PFI 2026/27'
ECAMPUS_PAGE = 'https://www.uniecampus.it/didattica/formazione-post-lauream-mondo-scuola-e-percorsi-abilitanti-docenti/percorsi-abilitanti-di-formazione-iniziale-degli-insegnanti-dpcm-4/8/23'
LINK_PAGE = "https://www.unilink.it/didattica/percorsi-formativi-abilitanti-60-30-36cfu-aa26-27"


def official(url):
    host = urlsplit(url).hostname or ""
    return urlsplit(url).scheme == "https" and any(
        host == domain or host.endswith("." + domain) for domain in OFFICIAL_HOSTS
    )


def official_read(url):
    target, charset, payload = read_url(url)
    if not official(target):
        raise ValueError("Reindirizzamento fuori dai domini ufficiali")
    return charset, payload


def notice_category(text):
    if re.search(r"prorog|riapertur|posti.vacanti|posti.residui", text, re.I): return "Proroga / riapertura"
    if re.search(r"rettific|integrazion", text, re.I): return "Rettifica / integrazione"
    if re.search(r"graduatori|scorriment|ammessi", text, re.I): return "Graduatorie / esiti"
    if re.search(r"bando|bandi", text, re.I): return "Bando"
    return "Documento ufficiale"


def official_notices(sources, state):
    found = {}
    for source in sources:
        if source["settore"] not in {"mur", "ateneo"}:
            continue
        recorded = state.get(source["nome"], {})
        if source.get("istituzione") and recorded.get("ultimoControlloRiuscito") and official(source["url"]):
            found.setdefault(source["url"], {"url": source["url"], "titolo": "Pagina di riferimento dell’ateneo", "fonte": source["nome"], "categoria": "Pagina ufficiale"})
        for url, label in recorded.get("links", {}).items():
            if not official(url):
                continue
            path = urlsplit(url).path
            description = f"{label} {path}"
            if source["settore"] == "mur":
                relevant = re.search(r"\b(?:1611|1609)\b|allegato[ _]+[ab](?:\b|_)", label, re.I)
            else:
                # On explicitly current-cycle pages, the linked label may omit the year.
                old_cycle = re.search(r"202[345]\s*[/_–-]\s*(?:202[456]|2[456])|\b(?:23|24|25)[/_-](?:24|25|26)\b", description)
                relevant = (CYCLE.search(description) and PFI.search(description) and NOTICE.search(description)) or (
                    source.get("pagina_ciclo") and not old_cycle and NOTICE.search(label) and
                    (PFI.search(description) or re.search(r"bando|riapertura|proroga|rettifica|graduatori|scorriment", label, re.I)))
            if source["nome"] == ECAMPUS_NAME:
                relevant = relevant and re.match(r"bando\b", label, re.I) and not re.search(r"tutor", path, re.I)
            if relevant:
                found[url] = {"url": url, "titolo": label, "fonte": source["nome"], "categoria": notice_category(description)}
    return sorted(found.values(), key=lambda record: (record["fonte"], record["titolo"]))



def it_date(day, month, year, hour="00:00"):
    months = "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split()
    return datetime(int(year), months.index(month.lower()) + 1, int(day), *map(int, hour.replace(".", ":").split(":")), tzinfo=ROME)


def torvergata_classes(text):
    section = re.search(r"Articolo\s+2\s*[–—-]\s*Posti disponibili(.*?)Articolo\s+3\s*[–—-]", text, re.I | re.S)
    if not section:
        raise ValueError("Tabella delle classi del bando Tor Vergata non riconosciuta")
    blocks = re.split(r"(?m)^\s*([AB][0-9O]\d{2}|[A-Z]{2}\d{2})\s*[-–—]", section.group(1))[1:]
    result = {}
    for raw, block in zip(blocks[::2], blocks[1::2]):
        code = raw.replace("BO", "B0")
        rows = re.findall(r"(?m)^.*?\s{2,}(\d+)\s{2,}(\d+)\s{2,}(\d+)\s{2,}(\d+)\s*$", block)
        if len(rows) != 1 or code in result:
            raise ValueError(f"Riga {code} non univoca nel bando Tor Vergata")
        total, ordinary, reserved, iefp = map(int, rows[0])
        if total != ordinary + reserved + iefp:
            raise ValueError(f"Totale incoerente per {code}")
        result[code] = [total, ordinary, reserved, iefp]
    if not result:
        raise ValueError("Nessuna classe verificabile nel bando Tor Vergata")
    return result


def apply_torvergata(bando, notices):
    charset, payload = official_read(TV_PAGE)
    page = payload.decode(charset, errors="replace")
    plain = " ".join(unescape(re.sub(r"<[^>]*>", " ", page)).split())
    if not CYCLE.search(plain) or not re.search(r"PFI 60 CFU e PFI 30 CFU", plain, re.I):
        raise ValueError("Pagina Tor Vergata del ciclo non riconosciuta")
    interval = re.findall(r"aperta dal (\d{1,2}) ([a-z]+) (\d{4}) fino alle ore (\d{1,2}[:.]\d{2}) del (\d{1,2}) ([a-z]+) (\d{4})", plain, re.I)
    if len(set(interval)) != 1:
        raise ValueError("Date di iscrizione Tor Vergata non univoche")
    d1, m1, y1, hour, d2, m2, y2 = interval[0]
    start, end = it_date(d1,m1,y1), it_date(d2,m2,y2,hour)
    if start.year != 2026 or end.year not in (2026,2027) or end <= start:
        raise ValueError("Date Tor Vergata incompatibili con il ciclo")
    from controlla import Page
    from urllib.parse import urljoin
    parser = Page(); parser.feed(page)
    candidates = {urljoin(TV_PAGE, href) for href,label in parser.links if re.fullmatch(r"(?:VAI AL BANDO|BANDO)",label.strip(),re.I) and urlsplit(href).path.lower().endswith(".pdf")}
    if len(candidates) != 1:
        raise ValueError("PDF del bando Tor Vergata non univoco")
    pdf_url = candidates.pop()
    _, pdf = official_read(pdf_url)
    if not pdf.startswith(b"%PDF-"):
        raise ValueError("Bando Tor Vergata non leggibile")
    text = subprocess.run(["pdftotext","-layout","-","-"],input=pdf,capture_output=True,check=True,timeout=20).stdout.decode()
    if not CYCLE.search(text):
        raise ValueError("PDF riferito a un ciclo diverso")
    classes = torvergata_classes(text)
    section = re.search(r"Articolo\s+7\s*[–—-]\s*Procedura di iscrizione(.*?)Articolo\s+8\b", text, re.I | re.S)
    if not section:
        raise ValueError("Procedura di iscrizione non riconosciuta")
    date = re.search(r"fino alle ore\s+(\d{1,2}[:.]\d{2})\s+del\s+(\d{2}/\d{2}/\d{4})", section.group(), re.I)
    if not date or datetime.strptime(date[2]+" "+date[1].replace(".",":"),"%d/%m/%Y %H:%M").replace(tzinfo=ROME) != end:
        raise ValueError("Scadenza della pagina e del PDF non concordanti: verificare eventuale proroga")
    bando.update(apertura=start.isoformat(), aperturaSoloGiorno=True, scadenza=end.isoformat(), fonte=TV_PAGE, documento=pdf_url, cdc=sorted(classes), postiBando=classes, riferimento="Articoli 2 e 7 del bando")
    bando.pop("stato", None)
    # New notices concerning ordinary admission may supersede this deadline.
    subsequent = [n for n in notices if n["fonte"].startswith("Tor Vergata") and n["url"] not in {TV_PAGE,pdf_url} and n.get("categoria") in {"Proroga / riapertura","Rettifica / integrazione"} and not re.search(r"vincitor|art\.?\s*13|completamento",n["titolo"],re.I)]
    if subsequent:
        bando["stato"] = "avviso_successivo"
        bando["avvisiSuccessivi"] = subsequent
        return "Possibile avviso successivo: verificare la scadenza nella fonte."
    bando.pop("avvisiSuccessivi",None)
    return f"{len(classes)} classi, {sum(v[0] for v in classes.values())} posti nel bando. Domande dal {start:%d/%m/%Y} al {end:%d/%m/%Y %H:%M}."


def apply_link(bando, notices):
    candidates = [row["url"] for row in notices
                  if row["fonte"].startswith("Link Campus") and
                  re.search(r"\b(?:posti\s+)?contingentati\b", row["titolo"], re.I) and
                  re.search(r"60\s*CFU", row["titolo"], re.I) and
                  not re.search(r"extra|vincitori|proroga|rettifica", row["titolo"], re.I)]
    if len(candidates) != 1:
        raise ValueError("Bando ordinario univoco non identificato nella pagina ufficiale")
    _, pdf = official_read(candidates[0])
    if not pdf.startswith(b"%PDF-"):
        raise ValueError("Il bando ordinario non è un PDF leggibile")
    result = subprocess.run(["pdftotext", "-layout", "-", "-"], input=pdf,
                            capture_output=True, check=True, timeout=20)
    content = " ".join(result.stdout.decode().split())
    section = re.search(r"Art\.\s*6\s*[–—-]\s*Modalità di presentazione della domanda.*?(?=Art\.\s*7\b)", content, re.I)
    if not section or not CYCLE.search(content):
        raise ValueError("Articolo sulle domande o anno accademico non riconosciuto")
    pairs = re.findall(
        r"a partire dalle ore\s+(\d{1,2}[:.]\d{2})\s+del\s+(\d{2}/\d{2}/\d{4})"
        r"\s+e\s+entro e non oltre le ore\s+(\d{1,2}[:.]\d{2})\s+del\s+(\d{2}/\d{2}/\d{4})",
        section.group(), re.I,
    )
    if len(pairs) != 1:
        raise ValueError("Coppia di orari di presentazione delle domande non univoca")
    start_time, start_day, end_time, end_day = pairs[0]
    parse = lambda day, time: datetime.strptime(f"{day} {time.replace('.', ':')}", "%d/%m/%Y %H:%M").replace(tzinfo=ROME)
    start, end = parse(start_day, start_time), parse(end_day, end_time)
    if start.year != 2026 or end.year not in (2026, 2027) or end <= start:
        raise ValueError("Intervallo delle domande incompatibile con il ciclo")
    if candidates[0] != bando["fonte"]:
        bando.pop("costo", None)
        bando["riferimento"] = "Bando ordinario, art. 6"
    bando.update(apertura=start.isoformat(), scadenza=end.isoformat(), fonte=candidates[0])
    if any(row["fonte"].startswith("Link Campus") and
           re.search(r"proroga|rettifica", row["titolo"], re.I) for row in notices):
        bando.pop("apertura", None)
        bando.pop("scadenza", None)
        bando["stato"] = "avviso_successivo"
        bando["fonte"] = LINK_PAGE
        return "Possibile proroga o rettifica. Visualizzata la pagina ufficiale per la scadenza."
    bando.pop("stato", None)
    return f"Domande dal {start:%d/%m/%Y %H:%M} al {end:%d/%m/%Y %H:%M} (ora italiana)."


def apply_unicamillus(bando):
    charset, payload = official_read(bando["fonte"])
    page = payload.decode(charset, errors="replace")
    if not re.search(r"2026/2027\s*[–-]\s*Regione Lazio", page, re.I):
        raise ValueError("Pagina Lazio del ciclo non riconosciuta")
    section = re.search(r"<h2\b[^>]*>\s*Bando di selezione\s*</h2>(.*?)</section>", page, re.I | re.S)
    if section and re.search(r"In via di definizione", section.group(1), re.I):
        classes = sorted(set(re.findall(r"<td\b[^>]*>\s*([A-Z]{1,2}\d{2,3})\s*</td>", page)))
        if classes:
            bando["cdc"] = classes
        bando["stato"] = "in_apertura"
        return f"Bando in definizione. {len(bando['cdc'])} classi elencate dalla pagina Lazio."
    bando["stato"] = "pagina_aggiornata"
    return "Sezione bando aggiornata. Visualizzato il collegamento ufficiale."


def ecampus_pdf_table(pdf):
    if not pdf.startswith(b"%PDF-"):
        raise ValueError("Il bando eCampus non è un PDF leggibile")
    result = subprocess.run(["pdftotext", "-layout", "-", "-"], input=pdf,
                            capture_output=True, check=True, timeout=20)
    _, marker, table = result.stdout.decode().replace("\f", "\n").partition("TABELLA A")
    if not marker:
        raise ValueError("Tabella A eCampus non identificata")
    return table


def ecampus_classes(pdf):
    table = ecampus_pdf_table(pdf)
    regions = json.loads((ROOT.parent.parent / "dati" / "posti.json").read_text())["regioni"]
    region_pattern = "|".join(re.escape(region.upper()) for region in regions)
    header = r"^ *REGIONE +CLASSI DI CONCORSO +POSTI *$"
    code = r"^\s*(?:[A-Z-]+(?: +[A-Z-]+)* +)?([A-Z]{1,2}\d{2,3})\s*[-–]"
    result = {}
    for block in re.split(header, table, flags=re.M)[1:]:
        region = re.findall(rf"^ *(?:({region_pattern}))(?: +.*)? *$", block, re.M)
        if not region and re.search(r"^ *EMILIA {2,}", block, re.M) and re.search(r"^ *ROMAGNA +", block, re.M):
            region = ["EMILIA-ROMAGNA"]
        if len(set(region)) != 1:
            raise ValueError("Regione eCampus non identificata in una sezione")
        name = next(item for item in regions if item.upper() == region[0])
        if name in result:
            raise ValueError("Regione eCampus ripetuta")
        rows = re.split(code, block, flags=re.M)[1:]
        classes = set()
        total = None
        subtotal = 0
        for index, (raw, details) in enumerate(zip(rows[::2], rows[1::2])):
            places = re.findall(r"^.* {3,}(\d+) *$", details, re.M)
            if index == len(rows)//2-1 and len(places) == 2:
                total = int(places.pop())
            if len(places) != 1:
                raise ValueError(f"{name}, {raw}: numero di posti del bando non univoco")
            subtotal += int(places[0])
            if int(places[0]) > 0:
                classes.add(re.sub(r"^([AB])(\d{2})$", r"\g<1>0\2", raw))
        if not rows or subtotal != total:
            raise ValueError(f"{name}: totale dei posti non verificabile ({subtotal}, {total})")
        result[name] = sorted(classes)
    if not result:
        raise ValueError("Nessuna regione nella tabella eCampus")
    return result


def apply_ecampus(bando, notices):
    winners = bando["tipo"] == "vincitori"
    selection = (r"proroga.*vincitori" if winners else r"\bcontingentati\b")
    charset, payload = official_read(ECAMPUS_PAGE)
    page = payload.decode(charset, errors="replace")
    if not re.search(r"BANDI DI ATTIVAZIONE 2026/2027", page, re.I):
        raise ValueError("Sezione eCampus del ciclo non riconosciuta")
    candidates = [row for row in notices if row["fonte"] == ECAMPUS_NAME and
                  re.search(selection, row["titolo"], re.I) and
                  urlsplit(row["url"]).path.lower().endswith(".pdf")]
    if len(candidates) != 1:
        raise ValueError("Documento eCampus non univoco nella pagina ufficiale")
    date = r"(\d{1,2})\s+([a-z]+)\s+(\d{4})"
    hour = r"(\d{1,2}[:.]\d{2})"
    interval = re.compile(r"è attiva\s+dal\s+"+date+r"\s+(?:alle\s+)?ore\s+"+hour+
                          r".*?entro\s+e\s+non\s+oltre\s+le\s+ore\s+"+hour+r"\s+del\s+"+date, re.I)
    matches = []
    for item in re.findall(r"<li\b[^>]*>(.*?)</li>", page, re.I | re.S):
        text = " ".join(re.sub(r"<[^>]*>", " ", item).split())
        if re.search(selection, text, re.I):
            matches.extend(interval.findall(text))
    if len(matches) != 1:
        raise ValueError("Date eCampus non univoche")
    months = "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split()

    def parse(day, month, year, time):
        if month.lower() not in months:
            raise ValueError("Mese eCampus non riconosciuto")
        month_number = months.index(month.lower()) + 1
        return datetime.strptime(f"{day}/{month_number}/{year} {time.replace('.', ':')}",
                                 "%d/%m/%Y %H:%M").replace(tzinfo=ROME)

    day, month, year, start_time, end_time, end_day, end_month, end_year = matches[0]
    start = parse(day, month, year, start_time)
    end = parse(end_day, end_month, end_year, end_time)
    if start.year != 2026 or end.year not in (2026, 2027) or end <= start:
        raise ValueError("Intervallo eCampus incompatibile con il ciclo")
    _, pdf = official_read(candidates[0]["url"])
    if not pdf.startswith(b"%PDF-"):
        raise ValueError("Documento eCampus non leggibile")
    if winners:
        originals = [row["url"] for row in notices if row["fonte"] == ECAMPUS_NAME and
                     re.search(r"vincitori", urlsplit(row["url"]).path, re.I) and
                     not re.search(r"proroga|rettifica", row["titolo"], re.I)]
        if len(originals) != 1:
            raise ValueError("Bando originario eCampus per vincitori non univoco")
        _, original = official_read(originals[0])
        table = ecampus_pdf_table(original)
        classes = sorted(set(re.findall(r"^ *([AB]\d{3}|[A-Z]{2}\d{2}) +", table, re.M)))
        if not classes:
            raise ValueError("Classi del bando eCampus per vincitori non riconosciute")
        bando.update(cdc=classes, bandoOriginario=originals[0])
    else:
        bando["cdcPerRegione"] = ecampus_classes(pdf)
    bando.update(apertura=start.isoformat(), scadenza=end.isoformat(), fonte=candidates[0]["url"])
    bando.pop("stato", None)
    return f"Domande dal {start:%d/%m/%Y %H:%M} al {end:%d/%m/%Y %H:%M} (ora italiana)."

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--diagnostica", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    data = json.loads(args.output.read_text())
    if data["annoAccademico"] != "2026/27" or data["versione"] != 1:
        raise ValueError("Formato o anno accademico non compatibile")
    sources = json.loads((ROOT / "fonti.json").read_text())
    state = json.loads(args.state.read_text())
    diagnostics = json.loads(args.diagnostica.read_text())
    notices = official_notices(sources, state)
    now = datetime.now(ROME)
    previous_notices = {notice["url"] for notice in data.get("avvisi", [])}
    new_notices = {notice["url"] for notice in notices} - previous_notices
    lines = ["# Rapporto aggiornamento automatico PFI · beta", "",
             f"Controllo eseguito il {now:%d/%m/%Y alle %H:%M} (ora italiana).", "",
             "## Bandi nelle schede di ricerca", ""]
    if not any(b["istituzione"] == TV_ID for b in data["bandi"]):
        data["bandi"].append({"istituzione": TV_ID, "regioni": ["Lazio"], "titolo": "PF60 e PF30 riservato", "fonte": TV_PAGE, "cdc": [], "verificaSospesa": True})
    names = {TV_ID: "Tor Vergata", "linkcampusuniversity": "Link Campus University", "unicamillus": "UniCamillus Lazio",
             "universitatelematicaecampus": "eCampus"}
    changed = False
    for bando in data["bandi"]:
        before = dict(bando)
        try:
            if bando["istituzione"] == TV_ID:
                message = apply_torvergata(bando, notices)
            elif bando["istituzione"] == "linkcampusuniversity":
                message = apply_link(bando, notices)
            elif bando["istituzione"] == "unicamillus":
                message = apply_unicamillus(bando)
            elif bando["istituzione"] == "universitatelematicaecampus":
                message = apply_ecampus(bando, notices)
            else:
                continue
        except (OSError, ValueError, http.client.HTTPException, subprocess.SubprocessError) as error:
            bando.clear()
            bando.update(before)
            if before.get("stato") != "avviso_successivo":
                bando["verificaSospesa"] = True
            lines.append(f"- **{names[before['istituzione']]}** — verifica incompleta ({error}).")
            continue
        bando.pop("verificaSospesa", None)
        changed |= before != bando
        lines.append(f"- **{names[bando['istituzione']]}** — {message}")
    if changed or not previous_notices:
        data["aggiornatoIl"] = now.date().isoformat()
    failed = {item["fonte"] for item in diagnostics["errori"]}
    partial = {item["fonte"] for item in diagnostics["errori"] if item["errore"].startswith("Controllo a rotazione:")}
    page_failed = {item["fonte"] for item in diagnostics["errori"] if not item["errore"].startswith(("Controllo a rotazione:", "PDF non verificato:"))}
    data["copertura"] = {"fonti":len(sources), "senzaErrori":len(sources)-len(failed), "parziali":len(partial), "note":diagnostics["errori"]}
    data["pagineAteneo"] = [{"istituzione":src["istituzione"], "fonte":src["url"], "nome":src["nome"], "controllo":state.get(src["nome"],{}).get("ultimoControlloRiuscito"), "verificaSospesa":src["nome"] in page_failed} for src in sources if src.get("istituzione") and official(src["url"])]
    data["scadenzeAteneo"] = []
    for src in sources:
        recorded = state.get(src["nome"], {})
        for term in recorded.get("termini", []):
            entry = {**term, "ateneo":src["nome"], "fonte":src["url"], "istituzione":src.get("istituzione"), "controllo":recorded.get("ultimoControlloRiuscito")}
            if src["nome"] in page_failed: entry["verificaSospesa"] = True
            data["scadenzeAteneo"].append(entry)
    lines.extend(["", "## Scadenze pubblicate dalle pagine degli atenei", ""])
    for term in data["scadenzeAteneo"]:
        value = "da verificare" if term.get("verificaSospesa") else term.get("scadenza", "da verificare")
        lines.append(f"- {term['ateneo']} · {term['percorso']}: {value} <{term['fonte']}>")
    data["controllatoIl"] = now.isoformat(timespec="minutes")
    data["avvisi"] = notices
    lines.extend(["", "## Documenti ufficiali individuati", "",
                  (f"{len(notices)} documenti, di cui {len(new_notices)} nuovi rispetto al rapporto precedente."
                   if previous_notices else f"{len(notices)} documenti nella prima rilevazione."), ""])
    for notice in notices:
        lines.append(f"- {notice['fonte']} · {notice['titolo']} <{notice['url']}>")
    lines.extend(["", "## Copertura delle fonti", "",
                  f"{len(sources) - len(failed)} fonti senza errori registrati su {len(sources)}."])
    for item in diagnostics["errori"]:
        lines.append(f"- {item['fonte']} · {item['errore']}")
    lines.extend(["", "Le fonti giornalistiche servono alla scoperta. Le pagine senza estrazione strutturata alimentano l’elenco dei documenti ufficiali. I posti autorizzati dell’Allegato A restano nel database ministeriale originale.", ""])
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    args.report.write_text("\n".join(lines))


if __name__ == "__main__":
    main()
