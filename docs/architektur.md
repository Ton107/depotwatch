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
    trade.js       Swing-Trades: CRV, Stückzahl nach Risiko, Vorschlag aus dem Chart, Verlauf und Ergebnis in R
    earnings.js    Quartalszahlen aus TradingView und Yahoo, Review fällig
    taxplan.js     Freibetrag-Optimierer, Krypto-Haltefrist
    behavior.js    Verhaltens-Spiegel
    company.js     Geschäftszahlen aus jeder Quelle in einer Form: Jahre, Quartale, zwölf Monate, Splits, Datenprüfung
    sec.js         Berichte der US-Börsenaufsicht (XBRL) in dieselbe Form bringen
    valuation.js   Bewertung über die Jahre, eingepreistes Wachstum, Szenarien, Preisspannen
    quality.js     Kennzahlen, Fundamental-Check, eigene Kriterien, F-Score, Schnappschüsse fürs Journal
    insight.js     setzt alles zu einem Unternehmen zusammen (Seite, Tabelle, Journal, Claude)
    technicals.js  Durchschnitte, RSI, MACD, ATR, Bollinger, Trend, Unterstützungen und Widerstände
    analyst.js     Datenblatt, Aufträge und Antwortformate für Claude
    verify.js      vergleicht Zahlen in Claudes Texten mit den Daten
    macro.js       Makro-Kacheln, Zinskurve, Lage in Sätzen
    names.js       Firmennamen, Branchen und Regionen
  services/      Netzwerkzugriffe (Yahoo, TradingView, Google News, Logos)
    eodhd.js       alle Bereiche von EODHD, die Depotwatch nutzt
    live.js        Livekurse über WebSocket, verbindet sich selbst neu
    sec.js         US-Börsenaufsicht
    claude.js      kurze Antworten und lange Analysen als Datenstrom, Kosten
  main/          Electron-Hauptprozess
    engine.js      Zustand, Abläufe, Snapshot für Oberfläche und Menüleiste
    autobackup.js  wöchentliche Kopie: Ordner vorschlagen, schreiben, zurücklesen, aufräumen
    features/      Erweiterungen der Engine: company, analyst, live, ideas, macro, datasources, fundamentals, earnings, risk, decisions, trades, backup, reports …
    store.js       JSON-Dateien mit atomarem Schreiben
    secrets.js     API-Key über safeStorage
    tray.js        Menüleiste
    preload.js     erlaubte Funktionen für die Oberfläche
    main.js        Fenster, Zeitplan, IPC, Dialoge
  renderer/      Oberfläche: ES-Module ohne Framework und ohne Build-Schritt
    lib/           DOM-Helfer, Formatierung, Charts, API-Brücke, Vorlagen, Schnellsuche
    lib/company/   die fünf Teile der Unternehmensseite
    views/         eine Datei pro Seite
  demo/          erfundene Dienste für den Demo-Modus
```

## Datenfluss

1. Der Import erzeugt normalisierte Buchungen (`model.normalizeTx`). Sie sind die einzige Quelle der Wahrheit.
2. `ledger.buildLedger` rechnet daraus Positionen, Einstand und realisierte Gewinne.
3. Die Engine holt Kurse, rechnet in die Basiswährung um und baut einen **Snapshot**: ein JSON-Objekt mit allem, was Oberfläche und Menüleiste anzeigen.
4. Jede Änderung löst `change` aus. Der Hauptprozess schickt den Snapshot (gedrosselt) an das Fenster und aktualisiert die Menüleiste.

Die Funktionen ab Version 1.1 liegen in `src/main/features/*.js` und werden mit `Object.assign(Engine.prototype, …)` in die Engine gemischt. Die Rechenlogik dahinter steckt in `src/core` und ist ohne Electron testbar.

## Geschäftszahlen

`features/company.js` lädt je Aktie ein **Dossier**: zuerst EODHD, dann SEC (USA), dann Yahoo; Lücken füllt die nächste Quelle. `core/company.js` bringt alles in dieselbe Form. Jede Zeile trägt den Tag der Veröffentlichung, damit eine Bewertung der Vergangenheit nie Zahlen nutzt, die damals niemand kannte. `core/insight.js` rechnet daraus Kennzahlen, Regeln, Bewertung und Szenarien. Die Unternehmensseite, die Tabelle, das Journal, der Entscheidungs-Check, die Kill-Kriterien und Claude bekommen dasselbe Ergebnis.

Eigene Annahmen, Kriterien, Analysen und Fragen liegen in `company-notes.json` und gehören zur Sicherung. Abgerufene Zahlen liegen in `cache-company.json`, Artikeltexte nur im Arbeitsspeicher.

## Livekurse

`services/live.js` hält je Markt eine Verbindung. Jeder Handel ändert den Kurs in der Engine; das Fenster bekommt höchstens einmal pro Sekunde eine kleine Nachricht (`live`) mit den bewegten Zahlen und tauscht nur diese aus, ohne die Seite neu zu bauen.

## Claude

Lange Aufträge laufen als **Job** im Hintergrund, mit Fortschritt, Abbruch und Kosten. Die Antwort folgt einem festen Schema, wird bereinigt und gegen das Datenblatt geprüft (`core/verify.js`). Szenarien von Claude sind nur Annahmen: Kurse daraus rechnet `core/valuation.js`.

## Sicherheit

Die Oberfläche läuft unter `app://depotwatch/` mit `contextIsolation`, `sandbox` und strenger CSP. Sie ruft den Hauptprozess nur über `window.api` mit einer festen Liste von Methoden auf. Der IPC-Handler prüft die Herkunft jedes Aufrufs.

## Demo-Modus

`npm run demo` startet `scripts/demo-server.js`: dieselbe Engine mit erfundenen Diensten und einem temporären Speicher, dazu ein kleiner HTTP-Server. Fehlt `window.api`, spricht die Oberfläche über `/api/<methode>` und Server-Sent Events mit ihm. Praktisch zum Entwickeln der Oberfläche ohne Electron.

## Tests

`npm test` führt die Tests in `test/` mit `node:test` aus. Die Beispieldateien in `test/fixtures/` sind ausgedacht.
