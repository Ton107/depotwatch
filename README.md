<p align="center">
  <img src="assets/icon-256.png" width="96" alt="">
</p>

<h1 align="center">Depotwatch</h1>

<p align="center">
  Dein Depot in der Menüleiste und jede Aktie bis in die Bilanz.<br>
  Geschäftszahlen über viele Jahre, Bewertung gegen die eigene Geschichte, Analysen mit Claude,<br>
  Investment-Thesen, Journal, Entscheidungs-Check, Radar und Kalender.<br>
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

![Unternehmensseite](docs/screenshots/company.png)

> Alle Zahlen und Texte auf den Screenshots sind erfunden und stammen aus dem Demo-Modus, auch die zu echten Firmennamen.

## Worum es geht

Die meisten Depot-Apps zeigen dir vor allem eins: wie sich die Kurse heute bewegt haben. Depotwatch zeigt das auch, aber vor allem soll es dir helfen, **langfristig bei deiner Strategie zu bleiben**:

- **Jede Aktie bis in die Bilanz:** Umsatz, Margen, Cashflow, Kapitalrendite und Schulden über viele Jahre, ein Fundamental-Check mit festen, sichtbaren Schwellen, die Bewertung gegen die eigene Geschichte, das Wachstum, das im Kurs steckt, und Szenarien, deren Annahmen du änderst. Für dein Depot, die Watchlist und jede Aktie, die du nachschlägst.
- **Analysen mit Claude, Zahlen vom Rechner:** Claude liest das ganze Datenblatt, Nachrichten und Pflichtmeldungen, prüft deine These und schreibt die stärkste Gegenthese. Rechnen darf es nicht: Kurse und Szenarien rechnet Depotwatch, und jede Zahl im Text wird mit den Daten verglichen.
- **Menüleiste mit Ruhemodus:** Die Performance steht oben in der Menüleiste (macOS) oder im Infobereich (Windows, Linux), wahlweise für heute, 7 Tage, 30 Tage, seit Jahresbeginn oder seit Kauf. Beträge lassen sich ausblenden, die Anzeige auch ganz.
- **Deine Aufteilung nach Risikoklassen:** Ein kurzer Fragebogen schlägt vor, wie viel in welche Klasse gehört, von *1 Basis* (breite ETFs) bis *5 Spekulativ* (Krypto, Hebel). Depotwatch stuft jede Position selbst ein, begründet die Einstufung und lässt dich sie ändern. Der Sparraten-Rechner verteilt neues Geld so, dass die Aufteilung wieder passt, ohne etwas zu verkaufen.
- **Entscheidungs-Check:** Vor einem Kauf oder Verkauf prüft Depotwatch deine eigenen Regeln: Klumpenrisiko, Zielaufteilung, fallendes Messer, Quartalszahlen in Kürze, Radar, Steuern, Tranchenplan. Die Entscheidung landet mit Begründung im Journal.
- **Swing-Trades mit Plan:** Getrennt vom Langfristigen, mit Einstieg, Stop, Ziel, Chance-Risiko und der Stückzahl, die zu deinem Risiko passt. Vorschläge kommen aus dem Chart. Depotwatch meldet sich an deinen Marken und zeigt später, ob du dich an den Plan gehalten hast.
- **Investment-These pro Position, mit Vorlagen:** Für Qualitätswerte, Wachstum, Zykliker, Turnarounds, Dividenden, ETFs, Spekulation und Krypto gibt es Leitfragen, passende Kill-Kriterien und Kennzahlen zum Anklicken. Nach den Quartalszahlen erinnert Depotwatch an ein kurzes Review.
- **Seit Kauf ehrlich gerechnet:** Einstand mit Gebühren, realisierte Gewinne nach FIFO, Dividenden, zeitgewichtete Rendite und für jede Position der Vergleich: *Wäre dasselbe Geld im MSCI World mehr wert?*
- **Radar mit festen Regeln:** „Neu bewerten“ erscheint nur bei harten Ereignissen wie Gewinnwarnung, Betrug, Zerschlagung oder Kapitalerhöhung, nicht bei Kurszielen und Marktgeplänkel.

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Einrichtung** | Assistent beim ersten Start: Anlageprofil (6 Fragen), Zielaufteilung, eigene Regeln, Import, Risikoklassen prüfen, Menüleiste, deine Keys für EODHD und Claude. Jederzeit erneut startbar. |
| **Import** | Trade-Republic-Transaktionsexport (CSV), allgemeine Buchungslisten (deutsch oder englisch, `;` oder `,`), Bestandslisten, Erfassung von Hand. Auf Wunsch automatisch aus dem Downloads-Ordner. Doppelte Buchungen werden erkannt. Name, IBAN und Verwendungszweck werden nie übernommen. |
| **Kurse & Logos** | Automatische Zuordnung der ISIN zu einem Kurssymbol und zum Firmenlogo, Krypto in Euro, Fremdwährungen in Euro umgerechnet, manuelle Korrektur möglich. |
| **Unternehmen** | Eine Seite pro Aktie mit fünf Teilen. *Überblick:* Fazit in Sätzen, Fundamental-Check, deine Kriterien, F-Score. *Zahlen:* Jahre, Quartale oder rollende zwölf Monate als Diagramme oder Tabelle, Umsatz nach Sparten und Regionen (USA), Schätzungen und Ergebnis gegen Erwartung. *Bewertung:* zehn Jahre KGV, EV/Umsatz, EV/EBITDA, KBV und Cashflow-Rendite, Preisspannen, eingepreistes Wachstum, Szenarien. *Nachrichten & Insider:* Artikel, Ton der Nachrichten, Käufe und Verkäufe der Führung und von US-Abgeordneten, Pflichtmeldungen, Dividenden. *Claude:* Analyse, Fragen und Antworten, frühere Analysen. |
| **Fundamental** | Alle Aktien aus Depot und Watchlist in einer Tabelle, sortierbar, mit deinen eigenen Kriterien. Zwei bis vier Aktien nebeneinander vergleichen. *Durchblick:* Einzelwerte, Branchen und Regionen über alle ETFs zusammen. *Depot-Prüfung* durch Claude. |
| **Ideen** | Aktiensuche für USA, Deutschland und Europa: Tausende Werte grob gefiltert, die besten Treffer mit allen Zahlen gegen deine Kriterien geprüft. |
| **Makro** | US-Zinskurve heute und früher, Staatsanleihen aus sechs Ländern (Bund, JGB, Gilt, BTP …) mit Abstand zum Bund, Realzinsen, Leitzinsen, Stress an Geld- und Kreditmarkt, VIX, Euro, Gold und Öl, dazu die Lage in Sätzen nach festen Regeln und auf Wunsch ein Macro Briefing von Claude. |
| **Livekurse & Kerzen** | Mit EODHD-Key laufen Kurse, Depotwert und Tageschart live. Kerzen mit 5 Minuten, 1 Stunde, 1 Tag und 1 Woche, dazu gleitende Durchschnitte, Bollinger-Bänder, RSI, MACD, Unterstützungen und Widerstände. |
| **Weitere Datenquellen** | Wer kein EODHD nutzt, kann Keys von Finnhub, Financial Modeling Prep und Alpha Vantage eintragen. Verbrauch und Limits stehen daneben, bei erreichtem Limit geht es automatisch mit TradingView und Yahoo weiter. |
| **Übersicht** | Depotwert, heute, seit Kauf, 7 und 30 Tage, seit Jahresbeginn, offene Aufgaben (fällige Reviews, erreichte Tranchen, Klassen außerhalb des Ziels), Chart 1T bis Max (Gewinn ohne neu investiertes Geld) mit großen Marktphasen, ihrem Grund und ihrer Wirkung auf dein Depot, Käufen und Verkäufen auf der Zeitachse, Index, Einzelwerten und Watchlist zum Vergleich in jedem Zeitraum, Messen zwischen zwei Punkten durch Ziehen, Depot-Karte mit Kacheln nach Gewicht und Entwicklung. |
| **Risikoklassen & Zielaufteilung** | Fünf Klassen, automatisch aus Schwankung und größtem Rückgang des letzten Jahres und der Art des Wertpapiers, mit Begründung, änderbar. Ziel pro Klasse und optional pro Position, Toleranz, Sparraten-Verteiler (nur Käufe), Rebalancing zur Information. |
| **Entscheidungs-Check** | Kauf und Verkauf gegen deine Regeln prüfen: Gewicht nach dem Kauf, Zielaufteilung, These vorhanden, Radar, Abstand zu Quartalszahlen, fallendes Messer, Rally-Bremse, Gebühr, Steuer nach FIFO, Krypto-Haltefrist, dazu Fundamental-Check, Bewertung und eingetretene Kill-Kriterien. Ergebnis als Journal-Eintrag. |
| **Swing-Trades** | Einstieg, Stop und Ziel in Euro oder in der Währung der Börse, Vorschlag aus Unterstützungen, Widerständen und Schwankung, Chance-Risiko nach deiner Regel (Standard 2 : 1), Stückzahl nach Risiko pro Trade (Standard 1 % des Depots). Mitteilung am Einstieg, am Stop und am Ziel, mit Livekursen auch vorbörslich. Stop nachziehen, passende Buchungen aus dem Import zuordnen, Auswertung in R. Verkaufen musst du selbst. |
| **Tranchenplan** | Eine Position in Schritten aufbauen: nach Kursmarken oder Terminen, Fortschritt, Käufe werden automatisch zugeordnet, Mitteilung bei erreichter Marke. Auch für Watchlist-Ideen. |
| **Thesen & Journal** | Vorlagen für 8 Anlagetypen mit Kill-Kriterien und Kennzahlen. Das Journal füllt sich mit: Anlass wählen, Depotwatch legt Zahlen, Veränderungen seit dem letzten Eintrag und Quartalsergebnis bereit, Claude formuliert auf Wunsch aus deinen Stichworten. Jeder Eintrag speichert die Kennzahlen des Tages, *Damals und heute* stellt sie später gegenüber. Messbare Kill-Kriterien prüft Depotwatch nach jeden Quartalszahlen selbst, auch für beobachtete Aktien. Dazu fällige Reviews und *Advocatus Diaboli* mit Claude. |
| **Quartalszahlen** | Termine, Erwartungen und Überraschung in Prozent für Depot und Watchlist, eigener Termin von Hand, Kursreaktion, Review-Erinnerung nach den Zahlen. Aufbereitung der letzten Zahlen (Ist gegen Erwartung, Wachstum, Margen, Erwartung fürs nächste Quartal, Schlagzeilen), optional zusammengefasst von Claude. |
| **Kalender** | Makrotermine nach Ländern und Quartalszahlen, Filter *Alle*, *Wichtig* und *Nur Top* (Zinsentscheide, Quartalszahlen großer Positionen), Liste oder Monat, einzelne Termine in den eigenen Kalender übernehmen, Export als .ics, Mitteilung am Morgen. |
| **Radar** | Ampel aus *Neu bewerten*, *Beobachten*, *Nur Rauschen* und *Ruhig*, mit Begründung, welche Regel gegriffen hat. Optional genauer mit Claude. |
| **Watchlist** | Ideen mit Begründung, Entscheidung und Kaufmarke. Zeigt später, ob Draußenbleiben richtig war. Umschalten zwischen Kursen und Kennzahlen; jede Aktie hat dieselbe Unternehmensseite wie eine Position, mit eigener These, eigenem Journal und eigenen Szenarien. Nach einem Kauf zieht alles ins Depot um. |
| **Wochenrückblick** | Einmal pro Woche reicht: Depot gegen Index, Gewinner und Verlierer, was ansteht. Auf Wunsch als Mitteilung am Sonntagabend. |
| **Analyse** | Woher die Rendite kommt (Beitrag jeder Position in Prozentpunkten), Gewichtung als Balken oder Kuchen, Anlageklassen, Währungen und Länder als Kuchen, Rendite pro Monat, jede Position gegen den Index, Risiko (Schwankung, größter Rückgang, Beta), Stresstest mit fünf Szenarien, Verhaltens-Spiegel (Dispositionseffekt, Verkäufe im Rückblick, Gebühren). |
| **Steuern & Erträge** | Schätzung für Deutschland: Abgeltungsteuer und Soli, Kirchensteuer, Aktienverlusttopf, Teilfreistellung, Krypto-Haltefrist, Sparerpauschbetrag. Freibetrag-Optimierer zum Jahresende. Vergleich mit dem, was der Broker einbehalten hat. |
| **Jahresbericht** | Rendite, Erträge, Steuern, Aufteilung und Disziplin eines Jahres, als PDF speicherbar. |
| **Bedienung** | Schnellsuche mit ⌘K (Windows und Linux: Strg K) für Seiten, Positionen und Aktionen. Hell und dunkel. |
| **Daten** | Alles bleibt lokal. Export als CSV, auf Wunsch jede Woche eine geprüfte Sicherung nach iCloud Drive, OneDrive oder in einen Ordner deiner Wahl, Wiederherstellung auch auf einem neuen Computer, Diagnose der Datenquellen. |

<details>
<summary>Weitere Screenshots</summary>

| | |
|---|---|
| **Unternehmensseite: Überblick**<br>![Unternehmensseite: Überblick](docs/screenshots/company.png) | **Zahlen über viele Jahre**<br>![Zahlen über viele Jahre](docs/screenshots/company-numbers.png) |
| **Bewertung, eingepreistes Wachstum, Szenarien**<br>![Bewertung, eingepreistes Wachstum, Szenarien](docs/screenshots/valuation.png) | **Analyse von Claude (Beispieltext)**<br>![Analyse von Claude (Beispieltext)](docs/screenshots/company-claude.png) |
| **Alle Aktien gegen deine Kriterien**<br>![Alle Aktien gegen deine Kriterien](docs/screenshots/companies.png) | **Ideen: stark und abverkauft**<br>![Ideen: stark und abverkauft](docs/screenshots/ideas.png) |
| **Makro**<br>![Makro](docs/screenshots/macro.png) | **Kerzen und Indikatoren**<br>![Kerzen und Indikatoren](docs/screenshots/candles.png) |
| **Nachrichten, Insider, US-Kongress**<br>![Nachrichten, Insider, US-Kongress](docs/screenshots/company-news.png) | **Journal, das sich mitfüllt**<br>![Journal, das sich mitfüllt](docs/screenshots/journal.png) |
| **These, Journal und Branchenvergleich**<br>![These, Journal und Branchenvergleich](docs/screenshots/thesis-figures.png) | **Watchlist mit Kennzahlen**<br>![Watchlist mit Kennzahlen](docs/screenshots/watchlist.png) |
| **Swing-Trade prüfen**<br>![Swing-Trade prüfen](docs/screenshots/trade-check.png) | **Laufender Swing-Trade**<br>![Laufender Swing-Trade](docs/screenshots/trade.png) |
| **Entscheidungs-Check**<br>![Entscheidungs-Check](docs/screenshots/decision-check.png) | **Position**<br>![Position](docs/screenshots/position.png) |
| **Marktphasen mit Grund und Vergleich mit Einzelwerten**<br>![Marktphasen mit Grund und Vergleich mit Einzelwerten](docs/screenshots/chart-events.png) | **Messen zwischen zwei Punkten**<br>![Messen zwischen zwei Punkten](docs/screenshots/chart-measure.png) |
| **Zielaufteilung**<br>![Zielaufteilung](docs/screenshots/allocation.png) | **Analyse, Risiko und Stresstest**<br>![Analyse, Risiko und Stresstest](docs/screenshots/analysis.png) |
| **Woher die Rendite kommt**<br>![Woher die Rendite kommt](docs/screenshots/contributions.png) | **Freibetrag-Optimierer**<br>![Freibetrag-Optimierer](docs/screenshots/taxes.png) |
| **Kalender**<br>![Kalender](docs/screenshots/calendar.png) | **Kalender als Monat**<br>![Kalender als Monat](docs/screenshots/calendar-month.png) |
| **Radar**<br>![Radar](docs/screenshots/radar.png) | **Wochenrückblick**<br>![Wochenrückblick](docs/screenshots/week.png) |
| **Einrichtung**<br>![Einrichtung](docs/screenshots/setup.png) | **Deine Keys**<br>![Deine Keys](docs/screenshots/datasources.png) |
| **Dunkel**<br>![Dunkel](docs/screenshots/overview-dark.png) |  |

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

## Deine Keys: EODHD und Claude

Depotwatch läuft ohne Keys. Richtig tief geht es mit zwei eigenen, die du in der Einrichtung oder unter *Einstellungen* einträgst. Beide liegen verschlüsselt im Schlüsselbund des Betriebssystems und werden beim Speichern sofort geprüft.

**[EODHD](https://eodhd.com)** liefert Geschäftszahlen über viele Jahre, Livekurse, Kerzen im Minutentakt, Nachrichten mit Text, Insider-Geschäfte, Pflichtmeldungen, die Aktiensuche und Zinsdaten. Alles zusammen gibt es im Tarif All-In-One. *Tarif prüfen* fragt jeden Bereich einmal ab und zeigt, was dein Key freischaltet; was fehlt, ersetzt Depotwatch, soweit es geht. Der Verbrauch steht daneben. Ohne Key kommen die Zahlen von US-Unternehmen direkt von der US-Börsenaufsicht SEC, alle anderen von Yahoo (etwa vier Jahre).

**[Claude](https://platform.claude.com)** analysiert Aktien und das ganze Depot, beantwortet Fragen zu den Zahlen, vergleicht Unternehmen, formuliert Journal-Einträge, schreibt Macro Briefings, ordnet Schlagzeilen im Radar ein und spielt den **Advocatus Diaboli**. Du wählst Modell und Denktiefe; vor jeder Analyse steht, was sie höchstens kostet, danach, was sie gekostet hat. Beim Anlegen des Keys wählst du bei *Scope* einen Workspace und bei *Expires* die Option *Never*. Gilt der Key für die ganze Organisation, trägst du in den Einstellungen zusätzlich die Workspace-ID ein.

Claude deutet, Depotwatch rechnet. Kurse aus Szenarien, Kennzahlen und Ampeln kommen immer aus festem Code. Zahlen im Text, die nicht in den Daten stehen, sind unterstrichen. Was genau an Claude geht, steht in [docs/datenquellen.md](docs/datenquellen.md): Kennzahlen, Nachrichten, deine Thesen und Gewichte in Prozent, **aber nie Stückzahlen oder Beträge**.

## Datenschutz

- Depotwatch hat keinen Server und kein Benutzerkonto, und es sendet keine Nutzungsdaten.
- Deine Buchungen liegen als JSON-Dateien in deinem Benutzerordner (*Einstellungen → Speicherort*).
- Die App fragt Zahlen, Kurse, Nachrichten und Termine direkt bei den Quellen ab (siehe unten). Dabei werden Kurssymbole und Namen deiner Wertpapiere übertragen, aber keine Stückzahlen oder Beträge.
- Deine Keys gehen nur an den jeweiligen Anbieter. Sie stehen in keiner Sicherung, keinem Export und keiner Diagnose.
- Die automatische Sicherung ist aus, bis du sie einschaltest. Sie legt eine unverschlüsselte Kopie ohne Keys in den Ordner, den du wählst. Liegt er in iCloud Drive oder OneDrive, liegt die Kopie auch dort.
- Der automatische Import ist aus, bis du ihn einschaltest. Dann liest Depotwatch im Downloads-Ordner nur CSV-Dateien, deren Spalten zum Trade-Republic-Export passen.

## Datenquellen und Grenzen

Mit deinem Key kommen Geschäftszahlen, Livekurse, Nachrichten und Zinsen von EODHD. Ohne Key und als Ersatz: Kurse von Yahoo Finance, Nachrichten von Google News, Termine und Quartalszahlen von TradingView (Ersatz: Forex Factory und Yahoo), Berichte von US-Unternehmen von der SEC und Logos über den Favicon-Dienst von Google. Bis auf EODHD und die SEC sind das **inoffizielle, kostenlose Schnittstellen**. Sie können sich ändern oder ausfallen, und Kurse können verzögert sein. Was zuletzt funktioniert hat, zeigt *Einstellungen → Diagnose*. Details: [docs/datenquellen.md](docs/datenquellen.md).

Bekannte Grenzen:

- Aktiensplits werden nicht automatisch erkannt. Die zusätzlichen Stücke bitte als *Einlieferung* zum Kurs 0 erfassen.
- Die Vorabpauschale für thesaurierende ETFs ist in der Steuerschätzung nicht enthalten.
- Derivate (Turbos, Optionsscheine) werden importiert, haben aber keine Kurse und werden zum Einstand bewertet.
- Risikoklassen, Stresstest und Steuerschätzung sind grobe Rechnungen aus vergangenen Kursen, keine Prognose.
- Fundamental-Check, Bewertung und Szenarien sind so gut wie die Daten. Bei europäischen Aktien fehlen öfter einzelne Posten; Depotwatch lässt die Regel dann weg und nennt Lücken unter *Hinweise zu den Daten*.
- Bei Swing-Trades zählt der Kurs der Heimatbörse, in Euro umgerechnet. Dein Handelsplatz kann leicht abweichen, und eine Mitteilung ersetzt keinen Stop beim Broker.
- Livekurse sind Handel an der Cboe (USA) und an Cboe Europe. Sie können um Cents von deinem Handelsplatz abweichen.

> **Keine Anlage- oder Steuerberatung.** Depotwatch ist ein Werkzeug zum Ordnen deiner eigenen Gedanken, Regeln und Zahlen. Die Entscheidungen triffst du. Maßgeblich sind die Abrechnungen und Steuerbescheinigungen deines Brokers.

## Entwicklung

```bash
npm test          # Tests der Kernlogik (node:test, ohne Abhängigkeiten)
npm run dev       # App mit Entwicklerwerkzeugen
npm run demo      # Oberfläche im Browser mit erfundenen Daten (-- --ohne-keys: ohne EODHD und Claude)
npm run docs      # schreibt docs/fundamental-regeln.md aus dem Code
```

Die Architektur ist in [docs/architektur.md](docs/architektur.md) beschrieben. Beiträge sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

[MIT](LICENSE)
