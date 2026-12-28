# Mitmachen

Danke, dass du helfen willst!

## Loslegen

```bash
npm install
npm test        # Kernlogik
npm run demo    # Oberfläche im Browser mit erfundenen Daten, http://localhost:5173
npm run dev     # Electron mit Entwicklerwerkzeugen
```

## Aufbau

- `src/core/` reine Logik ohne Netzwerk und ohne Electron (Import, Buchhaltung, Historie, Steuern, Radar, Kalender, Geschäftszahlen, Bewertung, Regeln). Hier bitte immer Tests ergänzen.
- `src/services/` Datenquellen (EODHD, SEC, Yahoo, TradingView, Google News, Claude).
- `src/main/` Electron-Hauptprozess: Engine, Speicher, Menüleiste, IPC.
- `src/renderer/` Oberfläche als ES-Module ohne Framework und ohne Build-Schritt.

Mehr in [docs/architektur.md](docs/architektur.md).

## Regeln

- **Keine echten Depotdaten** in Issues, Tests oder Screenshots. Für Beispiele bitte ausgedachte Daten nehmen, gern im Format von `test/fixtures/`.
- **Keine echten EODHD-Daten und keine Keys** in Code, Tests, Issues oder Screenshots. Die Daten dürfen nicht weitergegeben werden. Für Beispiele gibt es erfundene Firmen in `src/demo/fake-eodhd.js`, im Format der echten Antworten.
- Regeln und Schwellen des Fundamental-Checks stehen in `src/core/quality.js`. Danach `npm run docs` ausführen, sonst schlägt ein Test an.
- Keine Laufzeit-Abhängigkeiten ohne guten Grund. Die App kommt bisher ohne aus.
- In der Oberfläche kein `innerHTML` und keine Inline-Styles in HTML-Strings: Die Content-Security-Policy ist streng. Elemente mit `h()` aus `lib/dom.js` bauen.
- Ein neuer Broker-Import gehört nach `src/core/importers/`, mit einer ausgedachten Beispieldatei in `test/fixtures/` und einem Test.

## Neuen Broker unterstützen

1. Ein Modul mit `detect(headers)` und `parse(rows)` anlegen, das `normalizeTx`-Objekte zurückgibt (siehe `traderepublic.js`).
2. In `src/core/importers/index.js` vor dem allgemeinen Import eintragen.
3. Beispieldatei mit erfundenen Werten und Test ergänzen.

## Neue Version veröffentlichen

1. Version in `package.json` erhöhen und `CHANGELOG.md` ergänzen.
2. Auf GitHub unter *Releases → Draft a new release* einen Tag wie `v1.1.0` anlegen und den Release veröffentlichen.
3. Der Workflow „Release“ baut die Apps für macOS, Windows und Linux und hängt sie nach etwa 15 Minuten an den Release an.
