# SOB-Tracker

Sammelt stündlich Verspätungen, gemeldete Gründe und Ausfälle der Südostbayernbahn und zeigt sie auf einer eigenen Website. Läuft kostenlos bei GitHub, dein Rechner muss dafür nicht an sein.

## Einrichten

**1. Zugang zu den Bahndaten holen.** Auf https://developers.deutschebahn.com mit einem DB Kundenkonto anmelden, unter „Anwendungen“ eine Anwendung anlegen und **Client ID** und **API Key (Client Secret)** notieren. Danach im Katalog **OpenBoards** öffnen und den Plan **Free** für diese Anwendung abonnieren.

**2. Repository anlegen.** Auf https://github.com ein neues Repository `bahn-tracker` erstellen: **Public** und mit Haken bei „Add a README file“. Öffentlich muss es sein, weil Websites im kostenlosen Tarif nur so möglich sind. Damit sind auch die gesammelten Fahrplandaten öffentlich, deine Schlüssel nicht.

**3. Schlüssel hinterlegen.** Im Repository unter *Settings → Secrets and variables → Actions → New repository secret* zwei Einträge anlegen:
- `DB_CLIENT_ID`: die Client ID
- `DB_API_KEY`: der API Key (Client Secret)

**4. Website einschalten.** Unter *Settings → Pages* bei „Source“ **GitHub Actions** wählen.

**5. Dateien hochladen.** Diesen Ordner im Finder öffnen und **Cmd + Shift + Punkt** drücken, damit der versteckte Ordner `.github` sichtbar wird. Dann auf der Startseite des Repositorys *Add file → Upload files* wählen, **alle** Dateien und Ordner hineinziehen und mit *Commit changes* bestätigen.

Unter *Actions* startet der erste Lauf, er dauert etwa 10 bis 20 Minuten. Jeder der ersten zehn Läufe lädt zusätzlich drei vergangene Tage nach, bis die letzten 29 Tage im Archiv sind. Nach dem ersten Lauf steht die Website unter `https://DEIN-NAME.github.io/bahn-tracker/`.

## Wenn etwas nicht klappt

- **„Zugang abgelehnt“ im Lauf:** Schlüssel in Schritt 3 oder das OpenBoards-Abo aus Schritt 1 prüfen, dann unter *Actions* den Lauf neu starten.
- **Unter Actions erscheint nichts:** Der Ordner `.github` fehlt, siehe Schritt 5.
- **Lücken in den Daten:** GitHub startet geplante Läufe manchmal verspätet. Der nächste Lauf holt alles Fehlende nach, solange es höchstens 29 Tage zurückliegt.

## Aufbau

- `sammeln.mjs`: ruft Ankünfte und Abfahrten von 113 Stationen ab
- `daten/`: eine Datei pro Tag mit jeder Fahrt und jedem Halt, das ist dein Archiv
- `bauen.mjs`: macht daraus die Website und CSV-Dateien
- `lib/kern.mjs`: Zählregeln, geprüft durch `npm test`
- `lib/bahnhoefe.json`: Liste der abgefragten Stationen

Auf dem eigenen Rechner (Node 22): `DB_CLIENT_ID=… DB_API_KEY=… node sammeln.mjs && node bauen.mjs`

Daten: Deutsche Bahn, OpenBoards API, CC BY 4.0. Texte der Störungscodes nach dem Projekt Travel::Status::DE::IRIS.
