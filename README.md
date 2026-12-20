<p align="center">
  <img src="assets/icon-256.png" width="96" alt="">
</p>

<h1 align="center">Depotwatch</h1>

<p align="center">
  Dein Depot in der Menüleiste. Mit ehrlicher Performance, Investment-Thesen,<br>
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

- **Menüleiste:** Die Tagesperformance steht oben in der Menüleiste (macOS) oder im Infobereich (Windows, Linux). Ein Klick zeigt alle Positionen. Beträge lassen sich ausblenden, die Anzeige auch ganz.
- **Seit Kauf ehrlich gerechnet:** Einstand mit Gebühren, realisierte Gewinne nach FIFO, Dividenden, zeitgewichtete Rendite und ein Vergleich mit dem Index für jede einzelne Position: *Wäre dasselbe Geld im MSCI World mehr wert?*
- **Investment-These pro Position:** Warum du etwas hältst, woran du merkst, dass du falsch liegst (Kill-Kriterien), Zeithorizont, Überzeugung und ein Termin für die nächste Überprüfung.
- **Radar mit festen Regeln:** Schlagzeilen zu deinen Positionen werden nach festen Merkmalen eingeordnet. „Neu bewerten“ erscheint nur bei harten Ereignissen wie Gewinnwarnung, Betrug, Zerschlagung oder Kapitalerhöhung, nicht bei Kurszielen und Marktgeplänkel. Dieselben Schlagzeilen ergeben immer dasselbe Ergebnis.
- **Kalender:** Wichtige Makrotermine (Fed, EZB, CPI, Arbeitsmarkt …) und die Quartalszahlen deiner Positionen, mit Countdown und Export in deinen Kalender (.ics).

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Import** | Trade-Republic-Transaktionsexport (CSV), allgemeine Buchungslisten (deutsch oder englisch, `;` oder `,`), einfache Bestandslisten, Erfassung von Hand. Doppelte Buchungen werden erkannt. Name, IBAN und Verwendungszweck werden nie übernommen. |
| **Kurse** | Automatische Zuordnung der ISIN zu einem Kurssymbol (Heimatbörse bei Aktien, Xetra bei ETFs), Krypto in Euro, Fremdwährungen in Euro umgerechnet, manuelle Korrektur möglich. |
| **Übersicht** | Depotwert, Tagesperformance, Performance seit Kauf, realisierte Gewinne, Dividenden, Hinweise (z. B. Klumpenrisiko), Chart 1T bis Max. |
| **Position** | Chart, Kennzahlen, Vergleich mit dem Index, These und Kill-Kriterien, Kursalarme, Radar-Schlagzeilen, Journal, alle Buchungen. |
| **Radar** | Ampel aus *Neu bewerten*, *Beobachten*, *Nur Rauschen* und *Ruhig*, mit Begründung, welche Regel gegriffen hat. Optional genauer mit Claude. |
| **Kalender** | Makrotermine nach Ländern, Quartalszahlen deiner Positionen, Filter, Export als .ics, Mitteilung am Morgen. |
| **Watchlist** | Ideen mit Begründung und Entscheidung (*beobachten*, *bewusst nicht gekauft*, *gekauft*). Zeigt später, wie sich der Wert seit der Aufnahme entwickelt hat. |
| **Analyse** | Gewichtung, Anlageklassen, Währungen, Länder, jede Position gegen den Index, verkaufte Positionen. |
| **Steuern & Erträge** | Schätzung für Deutschland: Abgeltungsteuer und Soli, Kirchensteuer, Aktienverlusttopf, Teilfreistellung, Krypto-Haltefrist, Sparerpauschbetrag. Vergleich mit dem, was der Broker einbehalten hat. |
| **Thesen & Journal** | Fällige Überprüfungen, Positionen ohne These, Entscheidungstagebuch. |
| **Mitteilungen** | Kursalarme, starke Tagesbewegungen, Radar-Treffer, wichtige Termine des Tages. |
| **Daten** | Alles bleibt lokal. Export als CSV, Sicherung und Wiederherstellung als JSON. Hell und dunkel. |

<details>
<summary>Weitere Screenshots</summary>

| | |
|---|---|
| ![Position](docs/screenshots/position.png) | ![Radar](docs/screenshots/radar.png) |
| ![Kalender](docs/screenshots/calendar.png) | ![Analyse](docs/screenshots/analysis.png) |
| ![Steuern](docs/screenshots/taxes.png) | ![Dunkel](docs/screenshots/overview-dark.png) |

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

### Andere Broker

Eine CSV-Datei mit einer Zeile pro Buchung reicht. Die Spaltennamen werden auf Deutsch und Englisch erkannt:

```csv
Datum;Typ;ISIN;Name;Stück;Kurs;Betrag;Gebühr;Steuer
15.03.2024;Kauf;IE00B4L5Y983;iShares Core MSCI World;10;85,40;;1,00;
02.05.2024;Dividende;US0378331005;Apple;;;3,12;;0,47
```

Hast du keine Buchungsliste, geht auch eine **Bestandsliste** (ISIN, Name, Stück, Ø Kaufkurs). Jede Zeile wird dann als ein Kauf angelegt. Einzelheiten: [docs/import-formate.md](docs/import-formate.md).

## Claude (optional)

Ohne weitere Einrichtung arbeitet das Radar mit Schlüsselwort-Regeln. Mit einem eigenen [Anthropic-API-Key](https://console.anthropic.com) ordnet Claude die Schlagzeilen genauer ein und schreibt kurze Notizen zu den Kalenderterminen. Gesendet werden nur Schlagzeilen, Namen der Wertpapiere und Termine, **keine Stückzahlen und keine Beträge**. Der Key wird mit dem Schlüsselbund des Betriebssystems verschlüsselt gespeichert.

Die Ampel-Regeln bleiben dieselben. Claude liefert nur die Merkmale (Art der Nachricht, direkt oder indirekt betroffen, Tatsache oder Spekulation, Gewicht), die Entscheidung trifft fester Code. Mehr dazu: [docs/radar-regeln.md](docs/radar-regeln.md).

## Datenschutz

- Depotwatch hat keinen Server und kein Benutzerkonto, und es sendet keine Nutzungsdaten.
- Deine Buchungen liegen als JSON-Dateien in deinem Benutzerordner (*Einstellungen → Speicherort*).
- Die App fragt Kurse, Nachrichten und Termine direkt bei den Quellen ab (siehe unten). Dabei werden Kurssymbole und Namen deiner Wertpapiere übertragen, aber keine Stückzahlen oder Beträge.

## Datenquellen und Grenzen

Kurse kommen von Yahoo Finance, Nachrichten von Google News, Termine von TradingView (Ersatz: Forex Factory) und Logos über den Favicon-Dienst von Google. Das sind **inoffizielle, kostenlose Schnittstellen**. Sie können sich ändern oder ausfallen, und Kurse können verzögert sein. Details: [docs/datenquellen.md](docs/datenquellen.md).

Bekannte Grenzen:

- Aktiensplits werden nicht automatisch erkannt. Die zusätzlichen Stücke bitte als *Einlieferung* zum Kurs 0 erfassen.
- Die Vorabpauschale für thesaurierende ETFs ist in der Steuerschätzung nicht enthalten.
- Derivate (Turbos, Optionsscheine) werden importiert, haben aber keine Kurse und werden zum Einstand bewertet.

> **Keine Anlage- oder Steuerberatung.** Depotwatch ist ein Werkzeug zum Ordnen deiner eigenen Gedanken und Zahlen. Maßgeblich sind die Abrechnungen und Steuerbescheinigungen deines Brokers.

## Entwicklung

```bash
npm test          # Tests der Kernlogik (node:test, ohne Abhängigkeiten)
npm run dev       # App mit Entwicklerwerkzeugen
npm run demo      # Oberfläche im Browser mit erfundenen Daten
```

Die Architektur ist in [docs/architektur.md](docs/architektur.md) beschrieben. Beiträge sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

[MIT](LICENSE)
