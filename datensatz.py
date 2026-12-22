"""Lädt neue Dateien des offenen Datensatzes piebro/deutsche-bahn-data (CC BY 4.0)
und legt nur die Antworten der SOB-Bahnhöfe in ROH/ ab. sammeln-datensatz.mjs verarbeitet sie weiter."""
import gzip, io, json, os, re, sys, time, urllib.error, urllib.request
from datetime import date, datetime, timedelta, timezone
import pyarrow.parquet as pq, pyarrow.compute as pc

HF = os.environ.get("HF_URL", "https://huggingface.co")
REPO = "piebro/deutsche-bahn-data"
DATEN, ROH = os.environ.get("DATEN_ORDNER", "daten"), os.environ.get("ROH_ORDNER", "roh")
BUDGET = float(os.environ.get("MINUTEN", "25")) * 60
ANFANG = date(2025, 11, 3)  # ab hier enthält der Datensatz alle Bahnhöfe
los = time.time()

def hole(url):
    for versuch in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "bahn-tracker"}), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            fehler = e
        except OSError as e: fehler = e
        time.sleep(5 * 2 ** versuch)
    raise SystemExit(f"Abruf fehlgeschlagen: {url}: {fehler}")

def dateien(tag):
    ordner = f"raw_data/year={tag.year}/month={tag.month}/day={tag.day}"
    liste = hole(f"{HF}/api/datasets/{REPO}/tree/main/{ordner}")
    return [(x["path"], x["size"]) for x in json.loads(liste or b"[]") if x["path"].endswith(".parquet")]

evas = {e.zfill(8) for e in json.load(open("lib/bahnhoefe.json", encoding="utf-8"))}
MUSTER = r"/timetables/v1/(?:plan|fchg)/(?:" + "|".join(sorted(evas)) + r")(?:/|$)"

def filtere(pfad, ziel):
    inhalt = hole(f"{HF}/datasets/{REPO}/resolve/main/{pfad}")
    if inhalt is None: return 0
    n, f = 0, pq.ParquetFile(io.BytesIO(inhalt))
    with gzip.open(ziel, "wt", encoding="utf-8", compresslevel=1) as aus:
        for g in range(f.num_row_groups):
            if not pc.any(pc.match_substring_regex(f.read_row_group(g, ["url"])["url"], MUSTER)).as_py(): continue
            t = f.read_row_group(g, ["timestamp", "url", "response_data"])
            for z in t.filter(pc.match_substring_regex(t["url"], MUSTER)).to_pylist():
                if z["response_data"]:
                    # Der Abrufrechner des Datensatzes läuft in UTC
                    z["timestamp"] = z["timestamp"].replace(tzinfo=timezone.utc).isoformat(); aus.write(json.dumps(z, ensure_ascii=False) + "\n"); n += 1
    return n

os.makedirs(ROH, exist_ok=True)
p = f"{DATEN}/status-datensatz.json"
status = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
FASSUNG = 2  # erhöhen, wenn alle Tage neu eingelesen werden sollen
if status.get("fassung") != FASSUNG: status = {}
fertig = status.get("dateien", {})
heute = datetime.now(timezone.utc).date()
auftrag, nr = {"fassung": FASSUNG, "neu": {}, "zurueck": status.get("zurueck")}, 0

def bearbeite(tag, merken):
    global nr
    for pfad, groesse in dateien(tag):
        if fertig.get(pfad) == groesse: continue
        n = filtere(pfad, f"{ROH}/{nr:05d}.jsonl.gz"); nr += 1
        if merken: auftrag["neu"][pfad] = groesse
        print(f"{pfad.split('/')[-1]}: {n} Antworten, {time.time() - los:.0f} s", flush=True)

for i in range(3, -1, -1): bearbeite(heute - timedelta(days=i), True)
zurueck = date.fromisoformat(auftrag["zurueck"]) if auftrag["zurueck"] else heute - timedelta(days=3)
while zurueck > ANFANG and time.time() - los < BUDGET:
    zurueck -= timedelta(days=1); bearbeite(zurueck, False)
auftrag["zurueck"] = zurueck.isoformat()
json.dump(auftrag, open(f"{ROH}/auftrag.json", "w", encoding="utf-8"))
print(f"{nr} Dateien geladen, Rückblick bis {zurueck}.")
