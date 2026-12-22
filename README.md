<p align="center">
  <img src="assets/icon-256.png" width="96" alt="">
</p>

<h1 align="center">Depotwatch</h1>

<p align="center">
  Dein Depot in der Menüleiste. Mit ehrlicher Performance, Investment-Thesen,<br>
  Zielaufteilung nach Risikoklassen, einem Entscheidungs-Check vor jedem Kauf,<br>
  einem nüchternen Nachrichten-Radar und einem Makro- und Quartalszahlen-Kalender.<br>
  Läuft lokal, ohne Konto, ohne Cloud.
</p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#depot-importieren">Import</a> ·
  <a href="#funktionen">Funktionen</a> ·
  <a href="docs/">Dokumentation</a>
</p>

![Übersicht](docs/screenshots/overview.png)

> Alle Zahlen auf den Screenshots sind erfunden und stammen aus dem Demo-Modus.

## Worum es geht

Die meisten Depot-Apps zeigen dir vor allem eins: wie sich die Kurse heute bewegt haben. Depotwatch zeigt das auch, aber vor allem soll es dir helfen, **langfristig bei deiner Strategie zu bleiben**:

- **Menüleiste mit Ruhemodus:** Die Performance steht oben in der Menüleiste (macOS) oder im Infobereich (Windows, Linux), wahlweise für heute, 7 Tage, 30 Tage, seit Jahresbeginn oder seit Kauf. Beträge lassen sich ausblenden, die Anzeige auch ganz.
- **Deine Aufteilung nach Risikoklassen:** Ein kurzer Fragebogen schlägt vor, wie viel in welche Klasse gehört, von *1 Basis* (breite ETFs) bis *5 Spekulativ* (Krypto, Hebel). Depotwatch stuft jede Position selbst ein, begründet die Einstufung und lässt dich sie ändern. Der Sparraten-Rechner verteilt neues Geld so, dass die Aufteilung wieder passt, ohne etwas zu verkaufen.
- **Entscheidungs-Check:** Vor einem Kauf oder Verkauf prüft Depotwatch deine eigenen Regeln: Klumpenrisiko, Zielaufteilung, fallendes Messer, Quartalszahlen in Kürze, Radar, Steuern, Tranchenplan. Die Entscheidung landet mit Begründung im Journal.
- **Investment-These pro Position, mit Vorlagen:** Für Qualitätswerte, Wachstum, Zykliker, Turnarounds, Dividenden, ETFs, Spekulation und Krypto gibt es Leitfragen, passende Kill-Kriterien und Kennzahlen zum Anklicken. Nach den Quartalszahlen erinnert Depotwatch an ein kurzes Review.
- **Seit Kauf ehrlich gerechnet:** Einstand mit Gebühren, realisierte Gewinne nach FIFO, Dividenden, zeitgewichtete Rendite und für jede Position der Vergleich: *Wäre dasselbe Geld im MSCI World mehr wert?*
- **Radar mit festen Regeln:** „Neu bewerten“ erscheint nur bei harten Ereignissen wie Gewinnwarnung, Betrug, Zerschlagung oder Kapitalerhöhung, nicht bei Kurszielen und Marktgeplänkel.

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Einrichtung** | Assistent beim ersten Start: Anlageprofil (6 Fragen), Zielaufteilung, eigene Regeln, Import, Risikoklassen prüfen, Menüleiste, Claude. Jederzeit erneut startbar. |
| **Import** | Trade-Republic-Transaktionsexport (CSV), allgemeine Buchungslisten (deutsch oder englisch, `;` oder `,`), Bestandslisten, Erfassung von Hand. Auf Wunsch automatisch aus dem Downloads-Ordner. Doppelte Buchungen werden erkannt. Name, IBAN und Verwendungszweck werden nie übernommen. |
| **Kurse & Logos** | Automatische Zuordnung der ISIN zu einem Kurssymbol und zum Firmenlogo, Krypto in Euro, Fremdwährungen in Euro umgerechnet, manuelle Korrektur möglich. |
| **Eigene Datenquellen** | Optional mit eigenem API-Key: Finnhub, Financial Modeling Prep, EODHD, Alpha Vantage. Reihenfolge wählbar, Verbrauch und Limits im Blick, bei erreichtem Limit automatisch zurück zu TradingView und Yahoo. |
| **Übersicht** | Depotwert, heute, seit Kauf, 7 und 30 Tage, seit Jahresbeginn, offene Aufgaben (fällige Reviews, erreichte Tranchen, Klassen außerhalb des Ziels), Chart 1T bis Max (Gewinn ohne neu investiertes Geld) mit großen Marktphasen und ihrem Grund, Käufen und Verkäufen auf der Zeitachse, Index, Einzelwerten und Watchlist zum Vergleich in jedem Zeitraum, Messen zwischen zwei Punkten durch Ziehen, Depot-Karte mit Kacheln nach Gewicht und Entwicklung. |
| **Risikoklassen & Zielaufteilung** | Fünf Klassen, automatisch aus Schwankung und größtem Rückgang des letzten Jahres und der Art des Wertpapiers, mit Begründung, änderbar. Ziel pro Klasse und optional pro Position, Toleranz, Sparraten-Verteiler (nur Käufe), Rebalancing zur Information. |
| **Entscheidungs-Check** | Kauf und Verkauf gegen deine Regeln prüfen: Gewicht nach dem Kauf, Zielaufteilung, These vorhanden, Radar, Abstand zu Quartalszahlen, fallendes Messer, Rally-Bremse, Gebühr, Steuer nach FIFO, Krypto-Haltefrist. Ergebnis als Journal-Eintrag. |
| **Tranchenplan** | Eine Position in Schritten aufbauen: nach Kursmarken oder Terminen, Fortschritt, Käufe werden automatisch zugeordnet, Mitteilung bei erreichter Marke. Auch für Watchlist-Ideen. |
| **Thesen & Journal** | Vorlagen für 8 Anlagetypen mit Kill-Kriterien und Kennzahlen, Überprüfung mit Status je Kill-Kriterium, Journal-Vorlagen (Kauf, Nachkauf, Verkauf, Quartalszahlen-Review, Halten trotz Rücksetzer), fällige Reviews, *Advocatus Diaboli* mit Claude. Daneben die Kennzahlen des Unternehmens mit dem Branchenmedian und den letzten Quartalen, als Ausgangslage übernehmbar. Messbare Kill-Kriterien prüft Depotwatch nach jeden Quartalszahlen selbst. |
| **Quartalszahlen** | Termine, Erwartungen und Überraschung in Prozent für Depot und Watchlist, eigener Termin von Hand, Kursreaktion, Review-Erinnerung nach den Zahlen. Aufbereitung der letzten Zahlen (Ist gegen Erwartung, Wachstum, Margen, Erwartung fürs nächste Quartal, Schlagzeilen), optional zusammengefasst von Claude. |
| **Kalender** | Makrotermine nach Ländern und Quartalszahlen, Filter *Alle*, *Wichtig* und *Nur Top* (Zinsentscheide, Quartalszahlen großer Positionen), Liste oder Monat, einzelne Termine in den eigenen Kalender übernehmen, Export als .ics, Mitteilung am Morgen. |
| **Radar** | Ampel aus *Neu bewerten*, *Beobachten*, *Nur Rauschen* und *Ruhig*, mit Begründung, welche Regel gegriffen hat. Optional genauer mit Claude. |
| **Watchlist** | Ideen mit Begründung, Entscheidung und Kaufmarke. Zeigt später, ob Draußenbleiben richtig war. Vorschläge beim Tippen mit ISIN, WKN und aktuellem Kurs, ebenso bei der Buchung von Hand. |
| **Wochenrückblick** | Einmal pro Woche reicht: Depot gegen Index, Gewinner und Verlierer, was ansteht. Auf Wunsch als Mitteilung am Sonntagabend. |
| **Analyse** | Woher die Rendite kommt (Beitrag jeder Position in Prozentpunkten), Gewichtung als Balken oder Kuchen, Anlageklassen, Währungen und Länder als Kuchen, Rendite pro Monat, jede Position gegen den Index, Risiko (Schwankung, größter Rückgang, Beta), Stresstest mit fünf Szenarien, Verhaltens-Spiegel (Dispositionseffekt, Verkäufe im Rückblick, Gebühren). |
| **Steuern & Erträge** | Schätzung für Deutschland: Abgeltungsteuer und Soli, Kirchensteuer, Aktienverlusttopf, Teilfreistellung, Krypto-Haltefrist, Sparerpauschbetrag. Freibetrag-Optimierer zum Jahresende. Vergleich mit dem, was der Broker einbehalten hat. |
| **Jahresbericht** | Rendite, Erträge, Steuern, Aufteilung und Disziplin eines Jahres, als PDF speicherbar. |
| **Bedienung** | Schnellsuche mit ⌘K (Windows und Linux: Strg K) für Seiten, Positionen und Aktionen. Hell und dunkel. |
| **Daten** | Alles bleibt lokal. Export als CSV, Sicherung und Wiederherstellung als JSON, Diagnose der Datenquellen. |

<details>
<summary>Weitere Screenshots</summary>

| | |
|---|---|
| ![Marktphasen mit Grund und Vergleich mit Einzelwerten](docs/screenshots/chart-events.png) | ![Position](docs/screenshots/position.png) |
| ![Tageschart und Messen zwischen zwei Punkten](docs/screenshots/chart-measure.png) | |
| ![Entscheidungs-Check](docs/screenshots/decision-check.png) | ![Analyse](docs/screenshots/analysis.png) |
| ![Zielaufteilung](docs/screenshots/allocation.png) | ![Einrichtung](docs/screenshots/setup.png) |
| ![Kalender](docs/screenshots/calendar.png) | ![Wochenrückblick](docs/screenshots/week.png) |
| ![Risiko und Stresstest](docs/screenshots/analysis.png) | ![Freibetrag-Optimierer](docs/screenshots/taxes.png) |
| ![Radar](docs/screenshots/radar.png) | ![Thesen & Journal](docs/screenshots/journal.png) |
| ![These mit Kennzahlen und Quartalszahlen](docs/screenshots/thesis-figures.png) | ![Kalender als Monat](docs/screenshots/calendar-month.png) |
| ![Eigene Datenquellen](docs/screenshots/datasources.png) | ![Woher die Rendite kommt](docs/screenshots/contributions.png) |
| ![Watchlist](docs/screenshots/watchlist.png) | ![Dunkel](docs/screenshots/overview-dark.png) |

</details>

## Installation

### Fertige App

Unter [Releases](https://github.com/Ton107/depotwatch/releases) liegen fertige Pakete für macOS (`.dmg`), Windows (`.exe`) und Linux (`.AppImage`, `.deb`).
Für Macs mit Apple-Chip (M1 und neuer) die Datei mit `arm64` nehmen, für ältere Intel-Macs die mit `x64`.

> **macOS:** Die App ist nicht von Apple notarisiert. Beim ersten Start meldet macOS, dass sie nicht überprüft werden kann. Dann *Systemeinstellungen → Datenschutz & Sicherheit* öffnen und unten bei Depotwatch auf **Dennoch öffnen** klicken. Das ist nur einmal nötig.
>
> Meldet macOS stattdessen, die App sei **beschädigt**, hilft dieser Befehl im Terminal:
> ```
> xattr -cr /Applications/Depotwatch.app && codesign --force --deep --sign - /Applications/Depotwatch.app
> ```

### Aus dem Quellcode

Voraussetzung ist [Node.js](https://nodejs.org) 20 oder neuer.

```bash
git clone https://github.com/Ton107/depotwatch.git
cd depotwatch
npm install
npm start
```

Eigene Pakete bauen:

```bash
npm run dist:mac     # oder dist:win, dist:linux
```

### Ohne Installation ausprobieren

Der Demo-Modus startet die Oberfläche im Browser, mit erfundenen Kursen und einem Beispieldepot. Dafür wird Electron nicht gebraucht:

```bash
npm run demo
# dann http://localhost:5173 öffnen
```

## Depot importieren

### Trade Republic

1. In der Trade-Republic-App oder im Web-Banking den **Transaktionsexport** als CSV erstellen (zu finden im Profilbereich; die genaue Stelle ändert sich gelegentlich).
2. Die Datei in Depotwatch auf *Daten & Import* ziehen.
3. Fertig. Erneut importieren ist jederzeit möglich, schon vorhandene Buchungen werden übersprungen.

Mit *Einstellungen → Import* liest Depotwatch neue Exporte automatisch aus dem Downloads-Ordner. Dabei werden nur CSV-Dateien im Format des Trade-Republic-Exports gelesen.

### Andere Broker

Eine CSV-Datei mit einer Zeile pro Buchung reicht. Die Spaltennamen werden auf Deutsch und Englisch erkannt:

```csv
Datum;Typ;ISIN;Name;Stück;Kurs;Betrag;Gebühr;Steuer
15.03.2024;Kauf;IE00B4L5Y983;iShares Core MSCI World;10;85,40;;1,00;
02.05.2024;Dividende;US0378331005;Apple;;;3,12;;0,47
```

Hast du keine Buchungsliste, geht auch eine **Bestandsliste** (ISIN, Name, Stück, Ø Kaufkurs). Jede Zeile wird dann als ein Kauf angelegt. Einzelheiten: [docs/import-formate.md](docs/import-formate.md).

## Claude (optional)

Ohne weitere Einrichtung arbeitet das Radar mit Schlüsselwort-Regeln. Mit einem eigenen [Anthropic-API-Key](https://console.anthropic.com) ordnet Claude die Schlagzeilen genauer ein, schreibt kurze Notizen zu den Kalenderterminen, erklärt auf Wunsch, was an einem wichtigen Tag im Chart los war, und spielt bei deinen Thesen den **Advocatus Diaboli**: die stärksten Gegenargumente, schärfere Kill-Kriterien, fehlende Risiken.

Gesendet werden Schlagzeilen, Namen der Wertpapiere und Termine, beim Advocatus Diaboli zusätzlich deine These und deine Kill-Kriterien, **aber nie Stückzahlen oder Beträge**. Der Key wird mit dem Schlüsselbund des Betriebssystems verschlüsselt gespeichert.

Die Ampel-Regeln bleiben dieselben. Claude liefert nur die Merkmale (Art der Nachricht, direkt oder indirekt betroffen, Tatsache oder Spekulation, Gewicht), die Entscheidung trifft fester Code. Mehr dazu: [docs/radar-regeln.md](docs/radar-regeln.md).

## Datenschutz

- Depotwatch hat keinen Server und kein Benutzerkonto, und es sendet keine Nutzungsdaten.
- Deine Buchungen liegen als JSON-Dateien in deinem Benutzerordner (*Einstellungen → Speicherort*).
- Die App fragt Kurse, Nachrichten und Termine direkt bei den Quellen ab (siehe unten). Dabei werden Kurssymbole und Namen deiner Wertpapiere übertragen, aber keine Stückzahlen oder Beträge.
- Der automatische Import ist aus, bis du ihn einschaltest. Dann liest Depotwatch im Downloads-Ordner nur CSV-Dateien, deren Spalten zum Trade-Republic-Export passen.

## Datenquellen und Grenzen

Kurse kommen von Yahoo Finance, Nachrichten von Google News, Termine und Quartalszahlen von TradingView (Ersatz: Forex Factory und Yahoo) und Logos über den Favicon-Dienst von Google. Das sind **inoffizielle, kostenlose Schnittstellen**. Sie können sich ändern oder ausfallen, und Kurse können verzögert sein. Was zuletzt funktioniert hat, zeigt *Einstellungen → Diagnose*. Details: [docs/datenquellen.md](docs/datenquellen.md).

Bekannte Grenzen:

- Aktiensplits werden nicht automatisch erkannt. Die zusätzlichen Stücke bitte als *Einlieferung* zum Kurs 0 erfassen.
- Die Vorabpauschale für thesaurierende ETFs ist in der Steuerschätzung nicht enthalten.
- Derivate (Turbos, Optionsscheine) werden importiert, haben aber keine Kurse und werden zum Einstand bewertet.
- Risikoklassen, Stresstest und Steuerschätzung sind grobe Rechnungen aus vergangenen Kursen, keine Prognose.

> **Keine Anlage- oder Steuerberatung.** Depotwatch ist ein Werkzeug zum Ordnen deiner eigenen Gedanken, Regeln und Zahlen. Die Entscheidungen triffst du. Maßgeblich sind die Abrechnungen und Steuerbescheinigungen deines Brokers.

## Entwicklung

```bash
npm test          # Tests der Kernlogik (node:test, ohne Abhängigkeiten)
npm run dev       # App mit Entwicklerwerkzeugen
npm run demo      # Oberfläche im Browser mit erfundenen Daten
```

Die Architektur ist in [docs/architektur.md](docs/architektur.md) beschrieben. Beiträge sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

[MIT](LICENSE)
