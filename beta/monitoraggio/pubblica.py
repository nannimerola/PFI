"""Publish official documents and deadlines that can be read unambiguously."""
import argparse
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
NOTICE = re.compile(r"\b(?:bando|rettifica|proroga|avviso|allegato|decreto)\b", re.I)
OFFICIAL_HOSTS = ("mur.gov.it", "uniroma2.it", "uniroma1.it", "unilink.it", "unicamillus.org")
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


def official_notices(sources, state):
    found = {}
    for source in sources:
        if source["settore"] not in {"mur", "ateneo"}:
            continue
        for url, label in state.get(source["nome"], {}).get("links", {}).items():
            if not official(url):
                continue
            path = urlsplit(url).path
            description = f"{label} {path}"
            if source["settore"] == "mur":
                relevant = re.search(r"\b(?:1611|1609)\b|allegato[ _]+[ab](?:\b|_)", label, re.I)
            else:
                relevant = CYCLE.search(description) and PFI.search(description) and NOTICE.search(description)
            if relevant:
                found[url] = {"url": url, "titolo": label, "fonte": source["nome"]}
    return sorted(found.values(), key=lambda record: (record["fonte"], record["titolo"]))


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
    names = {"linkcampusuniversity": "Link Campus University", "unicamillus": "UniCamillus Lazio"}
    changed = False
    for bando in data["bandi"]:
        before = dict(bando)
        try:
            if bando["istituzione"] == "linkcampusuniversity":
                message = apply_link(bando, notices)
            elif bando["istituzione"] == "unicamillus":
                message = apply_unicamillus(bando)
            else:
                continue
        except (OSError, ValueError, subprocess.SubprocessError) as error:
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
