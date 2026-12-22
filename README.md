# SOB-Tracker

Sammelt laufend Verspätungen, gemeldete Gründe und Ausfälle der Südostbayernbahn und zeigt sie auf einer eigenen Website. Läuft kostenlos bei GitHub, dein Rechner muss dafür nicht an sein.

## Datenquelle

Oben in `.github/workflows/sammeln.yml` steht, woher die Daten kommen:

- `QUELLE: datensatz` (eingestellt): der offene Datensatz [deutsche-bahn-data](https://huggingface.co/datasets/piebro/deutsche-bahn-data). Kein Zugang nötig, Daten ab November 2025, etwa alle sechs Stunden ergänzt. **Enthält nur 41 von 113 SOB-Bahnhöfen**, Mühldorf zum Beispiel fehlt. Nur als Übergang gedacht.
- `QUELLE: openboards`: die offizielle Schnittstelle der Bahn, reicht 30 Tage zurück. Braucht ein Abo im DB API Marketplace und die beiden Schlüssel aus Schritt 1 und 3. Für stündliche Abrufe dann auch `cron` auf `'23 * * * *'` ändern.

## Einrichten

**1. Zugang zu den Bahndaten holen (nur für `openboards`).** Auf https://developers.deutschebahn.com mit einem DB Kundenkonto anmelden, unter „Anwendungen“ eine Anwendung anlegen und **Client ID** und **API Key (Client Secret)** notieren. Danach im Katalog **OpenBoards** öffnen und den Plan **Free** für diese Anwendung abonnieren.

**2. Repository anlegen.** Auf https://github.com ein neues Repository `bahn-tracker` erstellen: **Public** und mit Haken bei „Add a README file“. Öffentlich muss es sein, weil Websites im kostenlosen Tarif nur so möglich sind. Damit sind auch die gesammelten Fahrplandaten öffentlich, deine Schlüssel nicht.

**3. Schlüssel hinterlegen (nur für `openboards`).** Im Repository unter *Settings → Secrets and variables → Actions → New repository secret* zwei Einträge anlegen:
- `DB_CLIENT_ID`: die Client ID
- `DB_API_KEY`: der API Key (Client Secret)

**4. Website einschalten.** Unter *Settings → Pages* bei „Source“ **GitHub Actions** wählen.

**5. Dateien hochladen.** Diesen Ordner im Finder öffnen und **Cmd + Shift + Punkt** drücken, damit der versteckte Ordner `.github` sichtbar wird. Dann auf der Startseite des Repositorys *Add file → Upload files* wählen, **alle** Dateien und Ordner hineinziehen und mit *Commit changes* bestätigen.

Unter *Actions* startet der erste Lauf. Er lädt etwa 25 Minuten lang ältere Tage nach, weitere Läufe setzen das fort. Nach dem ersten Lauf steht die Website unter `https://DEIN-NAME.github.io/bahn-tracker/`.

## Wenn etwas nicht klappt

- **„Zugang abgelehnt“ im Lauf:** Schlüssel in Schritt 3 oder das OpenBoards-Abo aus Schritt 1 prüfen, dann unter *Actions* den Lauf neu starten.
- **Unter Actions erscheint nichts:** Der Ordner `.github` fehlt, siehe Schritt 5.
- **Lücken in den Daten:** Die Tabelle unter dem Tagesdiagramm zeigt, wie viele Stunden eines Tages erfasst sind.

## Aufbau

- `datensatz.py` und `sammeln-datensatz.mjs`: übernehmen neue Teile des offenen Datensatzes
- `sammeln.mjs`: ruft über OpenBoards Ankünfte und Abfahrten von 113 Stationen ab
- `daten/`: eine Datei pro Tag mit jeder Fahrt und jedem Halt, das ist dein Archiv
- `bauen.mjs`: macht daraus die Website und CSV-Dateien
- `lib/kern.mjs`: Zählregeln, geprüft durch `npm test`
- `lib/bahnhoefe.json`: Liste der abgefragten Stationen

Daten: Deutsche Bahn, CC BY 4.0; Datensatz deutsche-bahn-data von piebro, CC BY 4.0. Texte der Störungscodes nach dem Projekt Travel::Status::DE::IRIS.
