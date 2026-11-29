"""Compare official links and PDF bytes. Findings are evidence for review."""
import argparse
import datetime
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import urllib.error
import urllib.parse
import urllib.request

RELEVANT = re.compile(r"abilitant|formazione.iniziale|\bpfi\b|\b(?:30|36|60)\s*cf[ua]|\bband[oi]\b|prorog|rettific|allegato|1611", re.I)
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
        links[link] = label
    return links


def check(source, previous):
    url, charset, content = read_url(source["url"])
    links = relevant_links(source, url, charset, content)
    PDFs = {link: value for link, value in previous.get("pdf", {}).items() if link in links}
    issues = []
    if source["settore"] in {"ateneo", "mur"}:
        pdf_links = sorted(link for link in links if urllib.parse.urlparse(link).path.lower().endswith(".pdf"))
        if len(pdf_links) > 12:
            issues.append("Verificati solo 12 dei " + str(len(pdf_links)) + " PDF collegati.")
        pdf_links.sort(key=lambda link: (link in PDFs, link))
        for link in pdf_links[:12]:
            try:
                _, _, pdf = read_url(link)
                if not pdf.startswith(b"%PDF-"):
                    raise ValueError("Risposta diversa da PDF")
                PDFs[link] = hashlib.sha256(pdf).hexdigest()
            except (OSError, ValueError) as error:
                issues.append(f"PDF non verificato: {link} ({error})")
    added = [link for link,label in links.items() if previous.get("links", {}).get(link) != label] if previous else []
    removed = sorted(set(previous.get("links", {})) - set(links))
    changed = [link for link, digest in PDFs.items() if link in previous.get("pdf", {}) and previous["pdf"][link] != digest]
    return {"links": links, "pdf": PDFs}, added, removed, changed, issues


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    sources = json.loads((ROOT / "fonti.json").read_text())
    current = json.loads(args.state.read_text()) if args.state.exists() else {}
    lines = ["# Monitoraggio PFI 2026/27 · beta", "", datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="minutes"), ""]
    changes = {"nuovi_o_modificati": [], "rimossi": [], "pdf_sostituiti": [], "errori": []}
    for source in sources:
        name = source["nome"]
        previous = current.get(name, {})
        lines.append("## " + name)
        try:
            state, added, removed, changed, issues = check(source, previous)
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
        except (OSError, ValueError) as error:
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
