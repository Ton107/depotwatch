# Changelog

## 1.9.1 – 2026-12-29

Die Abschnitte im Depot-Chart sagen jetzt, was sie für dein Depot bedeuten.

### Geändert

- **Keine gefärbte Fläche mehr in der Ansicht „Wert“.** Die Linie enthält dort auch neu eingezahltes Geld und stieg deshalb manchmal mitten in einem roten Abschnitt. Jetzt zeigt ein Balken unter dem Chart den Zeitraum. Zeigst du auf den Namen, färbt sich der Abschnitt. In „Rendite“ bleibt die Fläche, weil die Linie dort ohne neues Geld läuft.
- **Ergebnis direkt am Namen:** Unter jedem Abschnitt steht, was dein Depot in dieser Zeit gemacht hat, ohne neu investiertes Geld, zum Beispiel „Depot −8,2 %“.
- **Liste unter dem Chart:** zeigt, welche Positionen am meisten gekostet oder gebracht haben, und sagt es dazu, wenn die Linie nur wegen neuer Käufe steigt.
- **Nur Abschnitte, die auch dein Depot getroffen haben:** Markt und Depot müssen in dieselbe Richtung gelaufen sein. Fällt nur eine deiner Positionen, nennt der Chart keinen Marktgrund mehr dafür.
- **Ruhigere Farben:** In „Rendite“ und bei Einzelwerten mischt sich die Füllung unter der Linie nicht mehr mit der Farbe der Abschnitte.

## 1.9.0 – 2026-12-28

Swing-Trades nach festen Regeln und eine Sicherung, an die du nicht denken musst.

### Neu

- **Swing-Trades im Entscheidungs-Check:** *Kauf prüfen → Swing-Trade*. Du gibst Einstieg, Stop und Ziel ein, in Euro wie beim Broker oder in der Währung der Börse. Depotwatch rechnet Chance-Risiko, Verlust am Stop, Gewinn am Ziel und die Stückzahl, die zu deinem Risiko pro Trade passt.
  - *Vorschlag aus dem Chart:* Stop unter der nächsten passenden Unterstützung, Ziel am nächsten passenden Widerstand, jeweils mit Begründung. Reicht das Chance-Risiko nicht, steht da, ab welchem Einstieg es passt.
  - *Regeln:* Chance-Risiko mindestens 2 : 1, höchstens 1 % des Depots Risiko pro Trade, Stop nicht im üblichen Tagesrauschen, ein Satz zum Auslöser. Die ersten beiden stellst du in den Einstellungen ein. Eine These verlangt der Check hier nicht.
  - *Warten auf den Einstieg:* Liegt der Einstieg woanders als der Kurs, meldet sich Depotwatch, wenn er erreicht ist, und auch, wenn der Plan vorher überholt ist.
- **Laufende Trades** auf Übersicht, Positionsseite und im Kerzenchart: Stand in R, Abstand zum Stop, was der Stop schon sichert. Mitteilung am Stop und am Ziel, mit Livekursen auch vor- und nachbörslich. War die App zu, prüft sie die verpassten Tage nach. Verkaufen musst du selbst, und der Stop gehört auch zu deinem Broker.
- **Stop nachziehen** mit Vorschlägen (Einstand, nächste Unterstützung). Nach unten geht es nur mit Begründung.
- **Auswertung in R** im Journal: Durchschnitt, Treffer, wie oft du den Plan eingehalten hast, dazu der eine Satz, der am meisten zählt. Käufe und Verkäufe aus dem Import schlägt Depotwatch zum passenden Trade vor.
- **Automatische Sicherung:** jede Woche eine Kopie nach iCloud Drive, OneDrive oder in einen Ordner deiner Wahl. Jede Kopie wird zurückgelesen und geprüft, die letzten zwölf bleiben liegen. Klappt es einmal nicht, sagt Depotwatch, warum. Einschalten unter *Daten & Import*. Keys stehen nie in der Datei.
- **Neuer Computer:** Schon der erste Schritt der Einrichtung bietet *Sicherung laden* an.

### Geändert

- **Verkaufs-Check:** Zu einem laufenden Swing-Trade steht dort, ob Stop oder Ziel erreicht ist. Neuer Verkaufsgrund „Mein Stop ist erreicht“.
- **Wochenrückblick** zeigt Trades, die eine Entscheidung brauchen, und die beendeten der Woche.
- **Daten & Import:** Sicherung und Export stehen jetzt oben. Vor dem Laden einer Sicherung fragt Depotwatch nach.

### Intern

- Bricht GitHub den Mac-Bau ab, weil gerade kein Rechner frei ist, startet er von selbst neu, bis zu dreimal.

## 1.8.0 – 2026-12-28

Depotwatch geht jetzt bis in die Bilanz. Grundlage sind zwei eigene Keys, die du unter *Einstellungen* einträgst: EODHD für die Zahlen, Claude für die Einordnung.

### Neu

- **Unternehmensseite für jede Aktie**, ob im Depot, auf der Watchlist oder nur nachgeschlagen. Fünf Teile:
  - *Überblick:* Fazit in Sätzen, Fundamental-Check mit festen Schwellen (ein Klick zeigt jede Regel, ihren Grund und die Grenze), deine eigenen Kriterien, F-Score.
  - *Zahlen:* Umsatz, Margen, Gewinn, Cashflow, Kapitalrendite, Schulden, Aktienzahl, Vorräte und Forderungen als Jahre, Quartale oder rollende zwölf Monate, als Diagramme oder Tabelle. Dazu Umsatz nach Sparten und Regionen (USA), Schätzungen der Analysten und Ergebnis gegen Erwartung.
  - *Bewertung:* KGV, EV/Umsatz, EV/EBITDA, KBV und Cashflow-Rendite über zehn Jahre, jeweils nur mit Zahlen, die damals schon veröffentlicht waren. Preisspannen aus mehreren Blickwinkeln, das Wachstum, das im Kurs steckt, und Szenarien für fünf Jahre, deren Annahmen du änderst.
  - *Nachrichten & Insider:* Artikel, Ton der Nachrichten, Käufe und Verkäufe der Führung und von US-Abgeordneten, Pflichtmeldungen, Dividenden, größte Eigentümer.
  - *Claude:* ausführliche Analyse mit Gegenthese, geprüfter These, Kill-Kriterien und Szenarien, dazu Fragen und Antworten. Frühere Analysen bleiben erhalten, die nächste sagt, was sich verändert hat.
- **Fundamental:** alle Aktien aus Depot und Watchlist in einer Tabelle, sortierbar und gegen deine Kriterien geprüft. Zwei bis vier Aktien vergleichen, auf Wunsch mit Claude; das Ergebnis bleibt gespeichert. *Durchblick* rechnet Einzelwerte, Branchen und Regionen über alle ETFs zusammen, die *Depot-Prüfung* lässt Claude das Ganze ansehen.
- **Ideen:** Aktiensuche für USA, Deutschland und Europa, zum Beispiel „Stark und abverkauft“. Die besten Treffer werden mit allen Zahlen gegen deine Kriterien geprüft.
- **Makro:** US-Zinskurve heute und früher, Staatsanleihen aus sechs Ländern mit Abstand zum Bund, Realzinsen, Leitzinsen, Stress an Geld- und Kreditmarkt, VIX, Euro, Gold und Öl, die Lage in Sätzen nach festen Regeln und ein Macro Briefing von Claude.
- **Livekurse:** Mit EODHD-Key laufen Kurse, Depotwert, Tageschart und Menüleiste live, für bis zu 50 Werte. Vor- und nachbörsliche Kurse stehen getrennt daneben.
- **Kerzen und Indikatoren:** 5 Minuten, 1 Stunde, 1 Tag und 1 Woche mit gleitenden Durchschnitten, Bollinger-Bändern, RSI, MACD, Volumen, Unterstützungen und Widerständen, dazu das Chartbild in Sätzen.
- **Journal, das sich mitfüllt:** Anlass wählen, dann liegen Zahlen, Veränderungen seit dem letzten Eintrag, Kill-Kriterien und Quartalsergebnis bereit. Claude formuliert auf Wunsch aus deinen Stichworten und fragt nach, wo die Begründung fehlt; die Stichworte lassen sich zurückholen. Jeder Eintrag speichert die Kennzahlen des Tages, *Damals und heute* stellt sie später gegenüber. Einträge lassen sich bearbeiten.
- **Zahlenprüfung:** Jede Zahl in einem Text von Claude wird mit den Daten verglichen, die Claude bekommen hat. Was sich nicht findet, ist unterstrichen.
- **US-Zahlen ohne Key** direkt von der US-Börsenaufsicht SEC, meist mehr als zehn Jahre.
- **Dokumentation aller Regeln und Schwellen** in [docs/fundamental-regeln.md](docs/fundamental-regeln.md), erzeugt aus dem Code.

### Geändert

- **Genauere Charts auch ohne Key:** der Tageschart in Schritten von einer Minute (vorher fünf), die Woche in fünf Minuten (vorher dreißig).
- **Watchlist:** schneller Wechsel zwischen Kursen und Kennzahlen, kürzeres Formular. Beobachtete Aktien haben These, Journal, Szenarien und automatische Kill-Kriterien wie eine Position; nach einem Kauf zieht alles ins Depot um.
- **Entscheidungs-Check:** prüft zusätzlich den Fundamental-Check, die Bewertung gegen die eigene Geschichte und ob ein Kill-Kriterium eingetreten ist.
- **Kill-Kriterien** verstehen jetzt auch ROIC, Nettoverschuldung zu EBITDA, Zinsdeckung, Aktienzahl, Cashflow-Rendite und „zwei Jahre in Folge“.
- **EODHD ist die erste Quelle**, sobald ein Key da ist, und springt ein, wenn Yahoo oder TradingView bei Kursen, Quartalsterminen oder Konjunkturkalender nichts liefern. *Tarif prüfen* zeigt, was dein Key freischaltet. Die übrigen Anbieter stehen eingeklappt darunter.
- **Menü** nach Depot, Unternehmen, Beobachten und Verwaltung gegliedert. Die Kürzel ⌘1 bis ⌘9 öffnen dieselben Seiten wie bisher.
- **Einrichtung:** ein Schritt für beide Keys. Ein Key wird beim Speichern sofort geprüft, auch in den Einstellungen. Wechselst du bei EODHD den Tarif und behältst den Key, merkt Depotwatch das und holt nach, was vorher fehlte.
- **Claude-Keys für eine ganze Organisation** funktionieren, wenn du die Workspace-ID einträgst. Fehlermeldungen von Claude stehen jetzt auf Deutsch da und sagen, was zu tun ist.

### Behoben

- Bei leerem Depot stand „null“ in der Seitenleiste.
- Ein neuer EODHD-Key wurde zuerst am Tageslimit des kostenlosen Tarifs gemessen. Depotwatch fragt jetzt vor dem ersten Abruf, was dein Tarif erlaubt.

## 1.7.0 – 2026-12-22

### Neu

- **Rendite und Vergleich auch für „1T“ und „1W“:** Die relative Ansicht, der Index und einzelne Wertpapiere gehen jetzt in jedem Zeitraum. In der Vergleichsliste stehen zusätzlich die Werte deiner Watchlist.
- **Verglichene Wertpapiere über den ganzen Zeitraum:** Die Linie läuft auch vor dem Kauf und nach dem Verkauf weiter. Kräftig ist sie, solange der Wert in deinem Depot lag, sonst dünn; Punkte markieren Kauf und Verkauf. Die Legende nennt die Haltedauer und was der Kurs in dieser Zeit gemacht hat.
- **Marktphasen:** Große Abverkäufe und Erholungen sind im Chart als Zeitspanne markiert, mit dem Grund darunter, zum Beispiel „Iran-Krieg“ oder „Nvidia-Krise“. Beim Drüberfahren hebt sich die Spanne hervor. Die Liste unter dem Chart zeigt Begründung, Wirkung auf dein Depot, stärkste Tage und auf Knopfdruck Schlagzeilen aus der Zeit. Markiert wird nur, was dich oder den Index wirklich stark bewegt hat. Wie das entschieden wird, steht in [docs/marktphasen.md](docs/marktphasen.md).

### Geändert

- **Käufe und Verkäufe über dem Chart** sind jetzt dünne Striche: Käufe nach oben, Verkäufe nach unten, je höher, desto größer. Was dicht beieinander liegt, teilt sich einen Strich; beim Drüberfahren stehen Summe und größte Trades. Die Symbole überlappen sich dadurch auch über viele Jahre nicht mehr.
- **Einzelne wichtige Tage** erscheinen nur noch mit einem klaren Grund: Quartalszahlen, eine echte Zinsänderung, Daten weit neben der Erwartung oder eine Position, die den Tag bestimmt hat.
- **Einzelwerte gegen den Index:** Hältst du den Vergleichsindex selbst als ETF, wird er nicht mehr mit sich selbst verglichen. Der angezeigte Unterschied kam nur daher, dass der Index zum Schlusskurs gerechnet wird und du zu einer anderen Uhrzeit gekauft hast, dazu Gebühren und Handelsplatz.

### Behoben

- **Falsche Ursachen im Chart:** Zinsentscheide aus Großbritannien und Daten, die wie erwartet ausfielen, standen als Grund für starke Tage im Chart. Es zählte jeder Termin des Tages, egal ob er etwas erklärt.
- **Mehrere Depots:** Käufe, Verkäufe und die Vergleichsliste im Chart zeigten alle Depots statt nur des gewählten. Nach einem Wechsel blieb der alte Chart stehen.
- Der Vergleich einzelner Positionen mit dem Index konnte für ältere Käufe einen zu späten Indexkurs nehmen, solange die Kurshistorie noch nicht vollständig geladen war.
- Die Vergleichsliste endete nach 24 Werten.

## 1.6.0 – 2026-12-22

### Neu

- **Messen im Chart:** Mit gedrückter Maustaste von einem Punkt zum anderen ziehen zeigt die Entwicklung dazwischen in Prozent und Euro, mit Zeitraum. Geht in jedem Chart und Zeitraum. Geld, das du dazwischen eingezahlt hast, zählt nicht als Gewinn; unter „Rendite“ stehen Index und verglichene Einzelwerte für denselben Abschnitt daneben. Ein Klick oder Escape entfernt die Messung.
- **Claude-Modelle:** Sonnet 5.6 (ersetzt 5.5) und Opus 5.6 stehen zur Auswahl.

### Geändert

- **Tageschart von 0 bis 24 Uhr:** Er zeigt nur noch den heutigen Tag, die Linie endet jetzt. Vorher legte er die letzten Sitzungen aller Börsen übereinander und mischte so gestern und heute.
- **„Heute“ beginnt überall um 0 Uhr**, auch in den Kacheln, Tabellen, Alarmen und der Menüleiste. Vor der Öffnung und am Wochenende steht der letzte Handelstag daneben.
- Heute gekaufte Stücke zählen ab ihrem Kaufpreis, die Kursbewegung davor nicht mehr als dein Gewinn. Fremdwährungen rechnet der Tageschart mit dem Wechselkurs der jeweiligen Uhrzeit um.
- Charts aktualisieren sich, ohne kurz zu verschwinden.

### Behoben

- **Charts ab „1M“, der Renditebeitrag und der Vergleich mit dem Index** behielten den Kurs vom ersten Abruf des Tages. Sie enden jetzt mit dem aktuellen Kurs und passen zum Depotwert.
- „7 Tage“, „30 Tage“ und „Seit Jahresbeginn“ zählten den letzten Handelstag nach Mitternacht und am Wochenende doppelt.
- **Claude mit Sonnet:** Seit 1.3.1 lehnte die API die Anfragen dieses Modells ab, das Radar fiel auf die Schlüsselwort-Regeln zurück. Depotwatch nutzt jetzt strukturierte Ausgaben, die alle Modelle können. „Verbindung testen“ prüft das gewählte Modell mit.
- Bitcoin und andere Werte, die rund um die Uhr laufen, messen „Heute“ ab Mitternacht deiner Zeit statt ab Mitternacht UTC.
- Die Mitteilung „Starke Tagesbewegung“ konnte nach Mitternacht für den Vortag noch einmal kommen.

## 1.5.0 – 2026-12-21

### Neu

- **Eigene Datenquellen mit API-Key (optional):** Finnhub, Financial Modeling Prep, EODHD und Alpha Vantage. Unter *Einstellungen → Datenquellen* trägst du einen Key ein, testest die Verbindung und legst die Reihenfolge fest. Kennzahlen, Quartale und Gewinn je Aktie gegen die Erwartung kommen zuerst von deinen Anbietern; was sie nicht liefern, oder wenn ein Limit erreicht ist, kommt wie bisher von TradingView und Yahoo. Neben jedem Anbieter steht, wie viele Abrufe heute (und pro Minute) schon verbraucht sind und wann das Tageslimit neu beginnt. Bei EODHD zeigt Depotwatch zusätzlich die Zahl des Anbieters selbst. Keys liegen verschlüsselt im Schlüsselbund und gehen nur an den jeweiligen Anbieter. In der Kennzahlen-Karte zeigt ein Tooltip, woher jede Zahl stammt.
- **Kill-Kriterien werden automatisch geprüft:** Kriterien mit Kennzahl, Richtung und Schwelle („Bruttomarge fällt unter 60 %“, „Umsatzwachstum zwei Quartale in Folge unter 20 %“, „KGV über 50“, „Kurs fällt unter 120 €“) prüft Depotwatch nach neuen Quartalszahlen, beim Speichern der These und regelmäßig. Neben jedem Kriterium steht das Ergebnis mit der Zahl. Wackelt ein Kriterium oder ist es eingetreten, kommt eine Mitteilung, und die Überprüfung der These startet mit diesem Stand.
- **Update-Hinweis:** Depotwatch fragt höchstens alle sechs Stunden bei GitHub nach einer neuen Version. Ist eine da, erscheint unten links ein Hinweis mit den Neuerungen und dem passenden Download. Installiert wird nichts von selbst; abschaltbar unter *Einstellungen → Über Depotwatch*.
- **Woher die Rendite kommt:** In der Analyse zeigt eine Karte für 1 Monat, seit Jahresbeginn, 1 Jahr oder gesamt, welche Positionen wie viel zur Depotrendite beigetragen haben, in Prozentpunkten und Euro. Neu investiertes Geld zählt nicht als Gewinn.

## 1.4.0 – 2026-12-21

### Neu

- **Kennzahlen neben These und Journal:** Wachstum, Margen, Eigenkapitalrendite, Bewertung und Verschuldung, jeweils neben dem Median der 40 größten US-gelisteten Werte derselben Branche. Dazu die letzten fünf Quartale mit Umsatz, Wachstum zum Vorjahr, Brutto- und Nettomarge. Ein Klick übernimmt die heutigen Werte als *Ausgangslage* in die These. *Ausgangswerte festhalten* speichert sie und zeigt später daneben, was sich seit der These verändert hat. Kennzahlen lassen sich als Vorschlag in die Kennzahlen der These übernehmen.
- **Quartalszahlen aufbereitet:** Umsatz und Gewinn je Aktie gegen die Erwartung der Analysten, Wachstum zum Vorjahresquartal, Margen gegen Vorquartal und Vorjahr, Erwartung fürs nächste Quartal, Kursreaktion, Bilanz der letzten vier Quartale und Schlagzeilen rund um die Veröffentlichung. „Review schreiben“ füllt das Journal mit diesen Zahlen und den Kennzahlen und Kill-Kriterien der These. Mit Claude-Key auf Wunsch eine kurze Zusammenfassung, nur aus diesen Zahlen und Schlagzeilen, mit Bezug zur These.
- **Kalender:** Stufe *Nur Top* mit den Zinsentscheiden von Fed, EZB und BoJ (wählbar: BoE, SNB, US-Inflation, US-Arbeitsmarktbericht) und den Quartalszahlen deiner großen Positionen (ab 5 % Depotanteil, einstellbar), diese mit drei Punkten. *Monat* als zweite Ansicht neben der Liste. Jeder Termin lässt sich mit *Zum eigenen Kalender hinzufügen* in den Kalender des Systems oder in Google Kalender übernehmen. Der Export als .ics folgt dem gewählten Filter.
- **Vorschläge beim Tippen** in der Watchlist und bei der Buchung von Hand: eigene Positionen, Watchlist, eine eingebaute Liste von rund 150 verbreiteten Aktien, ETFs und Kryptowährungen und die Online-Suche. Die Auswahl übernimmt Name, ISIN, WKN und Kurssymbol, das Datum steht auf heute und der letzte Kurs ist schon eingetragen (alles änderbar).

## 1.3.1 – 2026-12-21

### Behoben

- **Radar brach bei großen Depots ab** („Radar fehlgeschlagen: Expected ',' or ']' …“). Claude antwortet jetzt in einer festen Struktur, die die API selbst prüft, statt als freier Text. Die Schlagzeilen gehen in kleineren Paketen an Claude, drei davon gleichzeitig. Scheitert ein Paket, ordnen die Schlüsselwort-Regeln diese Schlagzeilen ein und Claude versucht es beim nächsten Lauf erneut. Alle Positionen werden also immer geprüft.
- Kalendernotizen und Advocatus Diaboli nutzen dieselbe feste Struktur.

## 1.3.0 – 2026-12-21

### Neu

- **Logos automatisch:** Depotwatch findet die Website jedes Wertpapiers selbst, zuerst aus einer eingebauten Liste (ISIN, Name, ETF-Anbieter, Kryptowährungen), sonst aus dem Unternehmensprofil bei Yahoo. Eine selbst eingetragene Website bleibt erhalten; ein leeres Feld gibt die Suche zurück an Depotwatch.
- **Vergleich im Chart als ausklappbare Liste** mit Suche und Gruppen (Index, im Depot, verkauft). Die gewählten Linien stehen als kleine Chips neben dem Knopf und lassen sich einzeln entfernen.
- **Übersichtlicheres Design:** Seitenleiste in Gruppen, ruhigere Karten, Positionsseite mit Reitern (Überblick mit dem Chart zuerst, These & Journal, Buchungen), Ereignisliste im Chart eingeklappt, Rechenhinweise hinter einem Info-Knopf.

## 1.2.0 – 2026-12-21

### Neu

- **Wichtige Ereignisse im Chart:** Unter der Zeitachse markiert Depotwatch die wenigen Tage, die dein Depot (oder eine einzelne Aktie) wirklich bewegt haben, mit Ursache und Wirkung: Quartalszahlen, wichtige Makrodaten wie Zinsentscheide und Inflation, breite Marktbewegungen oder ein einzelner Wert. Dazu siehst du, welche Positionen wie viel beigetragen haben, und auf Klick die Schlagzeilen vom Tag (mit Claude auch eine kurze Einordnung).
- **Käufe und Verkäufe auf der Zeitachse:** Neue Positionen und komplette Verkäufe sind deutlich markiert, Nachkäufe und Teilverkäufe dezent.
- **Einzelwerte vergleichen:** Im Depot-Chart lässt sich jede Position über die Depotrendite und den Index legen, jeweils ab ihrem ersten Kauf. Verkaufte Positionen gehen auch.

### Behoben

- Der Depot-Chart im Modus „Wert“ hat neu investiertes Geld als Gewinn gezählt. Dadurch standen zum Beispiel auf 1 Jahr +200 %, obwohl nur nachgekauft wurde. Jetzt zeigt er den Gewinn ohne Einzahlungen und die Rendite auf das eingesetzte Geld. Im Modus „Rendite“ steht weiter die zeitgewichtete Rendite.

### Außerdem neu

- **Depot-Karte** in der Übersicht: jede Position als Kachel, Fläche nach Gewicht, Farbe nach Entwicklung (heute, 7 Tage, 30 Tage, seit Kauf).
- **Kuchendiagramme** in der Analyse für Anlageklassen, Währungen und Länder, die Gewichtung wahlweise als Balken oder Kuchen.
- **Rendite pro Monat** als Säulendiagramm (letzte 24 Monate, zeitgewichtet, mit Gewinn und Einzahlungen im Tooltip).
- **Ist- und Ziel-Ring** in der Zielaufteilung.

## 1.1.0 – 2026-12-20

### Neu

- **Einrichtung beim ersten Start:** Anlageprofil mit sechs Fragen, Zielaufteilung, eigene Regeln, Import, Risikoklassen prüfen, Menüleiste und Claude. Jederzeit erneut startbar.
- **Risikoklassen 1 bis 5:** Depotwatch stuft jede Position aus Schwankung und größtem Rückgang des letzten Jahres und der Art des Wertpapiers ein, mit Begründung. Die Einstufung lässt sich ändern.
- **Zielaufteilung:** Ziel pro Risikoklasse und optional pro Position, Toleranz, Abweichungen, Sparraten-Verteiler ohne Verkäufe und Rebalancing zur Information.
- **Entscheidungs-Check** vor Kauf und Verkauf, mit deinen eigenen Regeln (Klumpenrisiko, Zielaufteilung, fallendes Messer, Rally-Bremse, Abstand zu Quartalszahlen, Radar, Steuer nach FIFO, Krypto-Haltefrist) und Journal-Eintrag.
- **Tranchenpläne** nach Kursmarken oder Terminen, für Positionen und Watchlist-Ideen, mit Fortschritt und Mitteilung.
- **Vorlagen** für Investment-Thesen (8 Anlagetypen mit Leitfragen, Kill-Kriterien und Kennzahlen), für das Journal und die Watchlist. Überprüfung der These mit Status je Kill-Kriterium.
- **Quartalszahlen-Ablauf:** Erwartungen, Überraschung in Prozent, Kursreaktion und Erinnerung an ein Review nach den Zahlen. Termine lassen sich von Hand eintragen.
- **Advocatus Diaboli** (mit Claude): die stärksten Gegenargumente zu deiner These, schärfere Kill-Kriterien, fehlende Risiken.
- **Ruhemodus** für die Menüleiste: 7 Tage, 30 Tage, seit Jahresbeginn oder seit Kauf statt heute. **Wochenrückblick** mit Mitteilung am Sonntagabend.
- **Analyse:** Risiko und Stresstest mit fünf Szenarien, Verhaltens-Spiegel (Dispositionseffekt, Verkäufe im Rückblick, Gebühren).
- **Freibetrag-Optimierer** zum Jahresende, Krypto-Stücke außerhalb der Haltefrist, Verluste.
- **Jahresbericht** als PDF.
- **Schnellsuche** mit ⌘K bzw. Strg K, Tastenkürzel ⌘1 bis ⌘9.
- **Automatischer Import** neuer Trade-Republic-Exporte aus dem Downloads-Ordner (abschaltbar, standardmäßig aus).
- **Diagnose** der Datenquellen mit Verbindungstest.
- Watchlist mit Kaufmarke und Mitteilung, wenn sie erreicht ist.

### Behoben

- Quartalszahlen erschienen nicht im Kalender, wenn es viele Makrotermine gab. Sie werden jetzt getrennt geladen und immer angezeigt, auch für die Watchlist.
- Nach einem Import werden die Quartalszahlen sofort aktualisiert.
- Die Grenze für Klumpenrisiko gilt nur noch für Einzelwerte, nicht für breite ETFs.

### Enthält auch 1.0.1

- macOS: Die App ist ad-hoc signiert und lässt sich auf Macs mit Apple-Chip öffnen.

## 1.0.1 – 2026-12-20

- macOS: Die App ist jetzt ad-hoc signiert. Auf Macs mit Apple-Chip ließ sich 1.0.0 sonst nicht öffnen („beschädigt“), jetzt reicht einmal „Dennoch öffnen“ in den Datenschutz-Einstellungen.
- Der Release-Workflow prüft die Signatur der Mac-Apps, bevor er sie veröffentlicht.

## 1.0.0 – 2026-12-20

Erste Version.

- Menüleiste mit Tagesperformance, fünf Anzeigemodi, Positionen und nächstem Termin
- Import: Trade-Republic-Transaktionsexport, allgemeine CSV-Buchungslisten, Bestandslisten, Erfassung von Hand
- Automatische Zuordnung von ISIN zu Kurssymbol, Fremdwährungen, Krypto
- Performance heute, seit Kauf, zeitgewichtet, Vergleich mit Index pro Position
- Investment-Thesen mit Kill-Kriterien und Überprüfungsdatum, Journal
- Radar mit festen Regeln, optional mit Claude
- Makro- und Quartalszahlen-Kalender mit .ics-Export
- Watchlist mit Entscheidungen
- Analyse: Gewichtung, Anlageklassen, Währungen, Länder
- Steuerschätzung für Deutschland
- Kursalarme und Mitteilungen
- CSV-Export, Sicherung und Wiederherstellung
- Demo-Modus im Browser
