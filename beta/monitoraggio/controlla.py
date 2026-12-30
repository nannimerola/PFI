"""Compare official links and PDF bytes. Findings are evidence for review."""
import argparse
import datetime
import hashlib
import http.client
from html.parser import HTMLParser
from html import unescape
from zoneinfo import ZoneInfo
import json
from pathlib import Path
import re
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

RELEVANT = re.compile(r"abilitant|formazione.iniziale|\bpfi\b|\b(?:30|36|60)\s*cf[ua]|\bband[oi]\b|prorog|rettific|riapertur|graduatori|scorriment|allegato|1611", re.I)
ROOT = Path(__file__).parent


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.parts = []
        self.href = None

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.parts = []

    def handle_data(self, text):
        if self.href:
            self.parts.append(text)

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            self.links.append((self.href, " ".join(" ".join(self.parts).split())))
            self.href = None


def read_url(url, limit=12_000_000):
    request = urllib.request.Request(url, headers={"User-Agent": "PFI-beta-monitor/1.0"})
    with urllib.request.urlopen(request, timeout=12) as response:
        content = response.read(limit + 1)
        if len(content) > limit:
            raise ValueError("Documento oltre il limite configurato")
        return response.geturl(), response.headers.get_content_charset() or "utf-8", content


def relevant_links(source, url, charset, content):
    html = content.decode(charset, errors="replace")
    if source["settore"] == "elenco":
        match = re.search(r'<h[2-4][^>]*>\s*I BANDI[^<]*</h[2-4]>', html, re.I)
        if not match:
            raise ValueError("Sezione bandi non riconosciuta")
        html = re.split(r'\[IN AGGIORNAMENTO\]|<h2[^>]*>\s*Corsi', html[match.end():], maxsplit=1, flags=re.I)[0]
    parser = Page()
    parser.feed(html)
    links = {}
    for href, label in parser.links:
        link = urllib.parse.urldefrag(urllib.parse.urljoin(url, href)).url
        target = urllib.parse.urlparse(link)
        if target.scheme != "https" or not target.hostname or not label:
            continue
        if source["settore"] == "elenco":
            if target.hostname.endswith("orizzontescuola.it"):
                continue
        elif not RELEVANT.search(label + " " + target.path):
            continue
        if source["settore"] == "notizie" and not re.search(r"abilitant|\bpfi\b|(?:30|36|60)[ -]?cf[ua]", label + " " + target.path, re.I):
            continue
        # Some official CMS pages expose literal spaces in PDF paths.
        link = urllib.parse.urlunsplit((target.scheme, target.netloc, urllib.parse.quote(target.path, safe="/:@!$&'()*+,;=-._~%"), target.query, ""))
        links[link] = label
    return links



def extract_terms(source, charset, content):
    """Only date patterns with identified scope, never infer an unknown deadline/hour."""
    plain = " ".join(unescape(re.sub(r"<[^>]*>", " ", content.decode(charset,errors="replace"))).split())
    months = "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split()
    results = []
    for spec in source.get("termini", []):
        matches = {tuple(sorted(m.groupdict().items())) for m in re.finditer(spec["pattern"], plain, re.I)}
        try:
            if len(matches) != 1: raise ValueError("Termine non univoco")
            value = dict(matches.pop()); year = int(value.get("anno") or spec["anno"])
            if year not in (2026,2027): raise ValueError("Anno non compatibile")
            day = datetime.date(year, months.index((value.get("mese") or spec["mese"]).lower())+1,int(value["giorno"]))
            raw_hour = value.get("ora")
            if raw_hour:
                hour = datetime.time(*map(int,raw_hour.replace(".",":").split(":")))
                deadline = datetime.datetime.combine(day,hour,ZoneInfo("Europe/Rome")).isoformat()
            else: deadline = day.isoformat()
            results.append({"percorso":spec["percorso"],"scadenza":deadline,"oraVerificata":bool(raw_hour)})
        except (ValueError, KeyError, TypeError):
            results.append({"percorso":spec["percorso"],"verificaSospesa":True})
    return results

def check(source, previous):
    url, charset, content = read_url(source["url"])
    links = relevant_links(source, url, charset, content)
    PDFs = {link: value for link, value in previous.get("pdf", {}).items() if link in links}
    issues = []
    checked = {link: value for link, value in previous.get("pdfControllati", {}).items() if link in links}
    if source["settore"] in {"ateneo", "mur"}:
        pdf_links = sorted(link for link in links if urllib.parse.urlparse(link).path.lower().endswith(".pdf"))
        limit = source.get("max_pdf", 12)
        if len(pdf_links) > limit:
            issues.append(f"Controllo a rotazione: fino a {limit} dei {len(pdf_links)} PDF collegati per esecuzione.")
        pdf_links.sort(key=lambda link: (link in PDFs, checked.get(link, ""), link))
        for link in pdf_links[:limit]:
            try:
                _, _, pdf = read_url(link)
                if not pdf.startswith(b"%PDF-"):
                    raise ValueError("Risposta diversa da PDF")
                PDFs[link] = hashlib.sha256(pdf).hexdigest()
                checked[link] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            except (OSError, ValueError, http.client.HTTPException) as error:
                issues.append(f"PDF non verificato: {link} ({error})")
    added = [link for link,label in links.items() if previous.get("links", {}).get(link) != label] if previous else []
    removed = sorted(set(previous.get("links", {})) - set(links))
    changed = [link for link, digest in PDFs.items() if link in previous.get("pdf", {}) and previous["pdf"][link] != digest]
    return {"links": links, "pdf": PDFs, "pdfControllati": checked, "ultimoControlloRiuscito": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"), "termini": extract_terms(source,charset,content)}, added, removed, changed, issues


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    sources = json.loads((ROOT / "fonti.json").read_text())
    current = json.loads(args.state.read_text()) if args.state.exists() else {}
    lines = ["# Monitoraggio PFI 2026/27 · beta", "", datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"), ""]
    changes = {"nuovi_o_modificati": [], "rimossi": [], "pdf_sostituiti": [], "errori": []}
    # Limit concurrent traffic; preserve per-source reports and old data on failure.
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(check, source, current.get(source["nome"], {})) for source in sources]
        for source, future in zip(sources, futures):
            name = source["nome"]
            previous = current.get(name, {})
            lines.append("## " + name)
            try:
                state, added, removed, changed, issues = future.result()
                current[name] = state
                lines.append("Prima rilevazione." if not previous else "Nessuna modifica rilevata." if not (added or removed or changed) else "Modifiche da verificare.")
                for key, links in [("nuovi_o_modificati", added), ("rimossi", removed), ("pdf_sostituiti", changed)]:
                    for link in links:
                        label = state["links"].get(link, previous.get("links", {}).get(link, ""))
                        changes[key].append({"fonte": name, "titolo": label, "url": link})
                        lines.append(f"- {key}: {label} <{link}>")
                for issue in issues:
                    changes["errori"].append({"fonte":name,"errore":issue})
                    lines.append("- " + issue)
            except (OSError, ValueError, http.client.HTTPException) as error:
                changes["errori"].append({"fonte":name,"errore":str(error)})
                lines.append("- Controllo non riuscito: " + str(error))
            lines.append("")
    args.state.parent.mkdir(parents=True, exist_ok=True)
    args.state.write_text(json.dumps(current, ensure_ascii=False, indent=2) + "\n")
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text("\n".join(lines) + "\n")
    args.report.with_suffix(".json").write_text(json.dumps(changes, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
