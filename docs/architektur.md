# Architektur

```
src/
  core/          reine Logik, ohne Netzwerk und ohne Electron (getestet)
    csv.js         CSV und Zahlenformate
    model.js       Buchungstypen, Normalisierung, Duplikate
    importers/     Trade Republic, allgemeine CSV, Bestandsliste
    ledger.js      Positionen, Ø-Einstand, FIFO, realisierte Gewinne, Jahreswerte
    history.js     Depotwert über die Zeit, zeitgewichtete Rendite, Benchmark-Vergleich
    compare.js     Haltezeiträume, Kurslinien und Depot über wenige Tage für den Vergleich im Chart
    keyevents.js   starke Tage, ihre Ursachen, Wirkung eines Zeitraums aufs Depot
    phases.js      Marktphasen mit Grund, Erkennen neuer Kursrutsche
    indexfamily.js welchem Index ein Fonds folgt
    tax.js         Steuerschätzung Deutschland
    radar.js       Merkmale, Schlüsselwort-Regeln, Ampel
    calendar.js    Makro- und Quartalstermine, ICS-Export
    alerts.js      Kursalarme
    symbols.js     ISIN → Kurssymbol, TradingView-Symbole, Logos
    fx.js          Wechselkurse
    risk.js        Volatilität, Drawdown, Beta, Risikoklassen, Stresstest
    targets.js     Fragebogen, Anlageprofile, Zielaufteilung, Sparraten-Verteiler
    checks.js      Regeln des Entscheidungs-Checks
    tranches.js    Tranchenpläne
    earnings.js    Quartalszahlen aus TradingView und Yahoo, Review fällig
    taxplan.js     Freibetrag-Optimierer, Krypto-Haltefrist
    behavior.js    Verhaltens-Spiegel
  services/      Netzwerkzugriffe (Yahoo, TradingView, Google News, Claude, Logos)
  main/          Electron-Hauptprozess
    engine.js      Zustand, Abläufe, Snapshot für Oberfläche und Menüleiste
    features/      Erweiterungen der Engine: earnings, risk, decisions, reports
    store.js       JSON-Dateien mit atomarem Schreiben
    secrets.js     API-Key über safeStorage
    tray.js        Menüleiste
    preload.js     erlaubte Funktionen für die Oberfläche
    main.js        Fenster, Zeitplan, IPC, Dialoge
  renderer/      Oberfläche: ES-Module ohne Framework und ohne Build-Schritt
    lib/           DOM-Helfer, Formatierung, Charts, API-Brücke, Vorlagen, Schnellsuche
    views/         eine Datei pro Seite
  demo/          erfundene Dienste für den Demo-Modus
```

## Datenfluss

1. Der Import erzeugt normalisierte Buchungen (`model.normalizeTx`). Sie sind die einzige Quelle der Wahrheit.
2. `ledger.buildLedger` rechnet daraus Positionen, Einstand und realisierte Gewinne.
3. Die Engine holt Kurse, rechnet in die Basiswährung um und baut einen **Snapshot**: ein JSON-Objekt mit allem, was Oberfläche und Menüleiste anzeigen.
4. Jede Änderung löst `change` aus. Der Hauptprozess schickt den Snapshot (gedrosselt) an das Fenster und aktualisiert die Menüleiste.

Die Funktionen ab Version 1.1 liegen in `src/main/features/*.js` und werden mit `Object.assign(Engine.prototype, …)` in die Engine gemischt. Die Rechenlogik dahinter steckt in `src/core` und ist ohne Electron testbar.

## Sicherheit

Die Oberfläche läuft unter `app://depotwatch/` mit `contextIsolation`, `sandbox` und strenger CSP. Sie ruft den Hauptprozess nur über `window.api` mit einer festen Liste von Methoden auf. Der IPC-Handler prüft die Herkunft jedes Aufrufs.

## Demo-Modus

`npm run demo` startet `scripts/demo-server.js`: dieselbe Engine mit erfundenen Diensten und einem temporären Speicher, dazu ein kleiner HTTP-Server. Fehlt `window.api`, spricht die Oberfläche über `/api/<methode>` und Server-Sent Events mit ihm. Praktisch zum Entwickeln der Oberfläche ohne Electron.

## Tests

`npm test` führt die Tests in `test/` mit `node:test` aus. Die Beispieldateien in `test/fixtures/` sind ausgedacht.
