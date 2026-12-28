# Datenquellen

Mit deinem eigenen EODHD-Key kommt das meiste aus einer Hand. Ohne Key, für alles, was der Tarif nicht enthält, und wenn ein Limit erreicht ist, nutzt Depotwatch frei erreichbare Schnittstellen. Diese sind bis auf die SEC **nicht offiziell dokumentiert** und können sich ändern. Wenn eine Quelle ausfällt, zeigt die App den letzten bekannten Stand und sagt das dazu.

## Mit EODHD-Key

Alle Bereiche zusammen enthält der Tarif *All-In-One*. *Einstellungen → EODHD → Tarif prüfen* fragt jeden einmal ab.

| Was | Wofür | Häufigkeit | Abrufe |
|---|---|---|---|
| Geschäftszahlen: Gewinnrechnung, Bilanz, Cashflow, Schätzungen, Profil | Unternehmensseite, Aufstellung, Kriterien, Journal, Kill-Kriterien, Ideen | höchstens einmal am Tag je Aktie, sofort nach neuen Quartalszahlen | 10 |
| Livekurse (WebSocket): Aktien USA und Europa, Währungen, Krypto | Kurse, Depotwert, Tageschart, Menüleiste, Alarme | laufend, höchstens 50 Werte: zuerst dein Depot, dann die Watchlist | 0 |
| Tageskurse, Splits | Kerzen, Charttechnik | alle 15 Minuten, wenn du den Chart ansiehst | 1 |
| Kerzen mit 5 Minuten und 1 Stunde | Chart | beim Öffnen | 5 |
| Nachrichten mit Text | Unternehmensseite, Claude | stündlich je Aktie, die du öffnest | 5 |
| Ton der Nachrichten | Unternehmensseite | alle 12 Stunden | 10 |
| Insider-Geschäfte (Form 4), Pflichtmeldungen (8-K), US-Kongress, Umsatz nach Sparten und Regionen | nur US-Unternehmen | ein- bis zweimal am Tag, wenn du die Seite öffnest, Sparten einmal pro Woche | je 10 |
| Dividenden | Unternehmensseite | einmal am Tag | 1 |
| Inhalt von ETFs | Durchblick | einmal pro Woche | 10 |
| Aktiensuche | Ideen | auf Knopfdruck; jeder geprüfte Treffer kostet zusätzlich seine Geschäftszahlen | 5 |
| US-Zinskurve, Realzinsen, Leitzinsen, Geld- und Kreditmarkt, Konjunkturdaten | Makro | alle 6 bis 24 Stunden | je 1 |
| Staatsanleihen mit 2, 10 und 30 Jahren: USA, Deutschland, Frankreich, Italien, Großbritannien, Japan | Makro | alle 12 Stunden | je 1 |
| Kurse, Tageskurse, Quartalstermine, Konjunkturkalender | Reserve, wenn Yahoo oder TradingView nichts liefern | nur bei Bedarf | 1 bis 15 |

Depotwatch fragt vor dem ersten Abruf, wie viele am Tag dein Tarif erlaubt, zählt mit und hört vorher auf.

**Genauigkeit:** US-Livekurse sind Handel an der Cboe EDGX, europäische an Cboe Europe, keine Kurse deiner Heimatbörse. Vor- und nachbörsliche Kurse stehen getrennt daneben und ändern „Heute“ nicht. Weicht ein Livekurs unplausibel stark ab, wird er verworfen.

**Privat bleiben:** Die Tarife für Privatkunden gelten für eine Person und die eigene Auswertung. Nimm deinen eigenen Key, und stell keine Screenshots oder Exporte mit echten EODHD-Daten öffentlich ein. In diesem Repository liegen nur erfundene Zahlen.

## Ohne Key und als Ersatz

| Was | Quelle | Häufigkeit |
|---|---|---|
| Kurse, Charts, Wechselkurse | Yahoo Finance (`query1.finance.yahoo.com/v8/finance/chart`), Tageschart in Schritten von einer Minute, Woche in fünf Minuten | alle 2 Minuten (einstellbar) |
| Geschäftszahlen von US-Unternehmen | US-Börsenaufsicht SEC (`data.sec.gov`), offiziell und kostenlos, meist mehr als zehn Jahre | einmal pro Woche und nach neuen Quartalszahlen |
| Geschäftszahlen anderer Unternehmen, Schätzungen, Profil | Yahoo Finance: etwa vier Jahre und fünf Quartale | einmal pro Woche und nach neuen Quartalszahlen |
| ISIN → Kurssymbol | Yahoo Finance Suche | einmal pro Wertpapier |
| Quartalszahlen: Termine, Erwartungen, Überraschung | TradingView Screener (Spalten werden einzeln geprüft), ersatzweise Yahoo `quoteSummary` | alle 12 Stunden, nach jedem Import |
| Kursreaktion auf Quartalszahlen | Tagesschlusskurse von Yahoo Finance | beim Review |
| Makrokalender | TradingView Economic Calendar, ersatzweise Forex Factory (nur laufende Woche) | einmal am Tag |
| Schlagzeilen | Google News RSS | einmal am Tag oder auf Knopfdruck |
| Website für das Logo (falls nicht in der eingebauten Liste) | Yahoo Finance, Unternehmens- bzw. Fondsprofil | einmal je Wertpapier, bei Misserfolg erneut nach 14 Tagen |
| Schlagzeilen zu einem Tag oder einer Marktphase im Chart | Google News RSS, Suche auf diese Zeit begrenzt | nur auf Knopfdruck |
| Gründe für Marktphasen im Chart | eingebaute Liste (offline, [Marktphasen](marktphasen.md)); für Kursrutsche des Index, die dort fehlen, Google News RSS mit einer allgemeinen Börsensuche ohne deine Werte | einmal je Kursrutsch, danach gespeichert |
| Makrodaten früherer Tage (Ursachen im Chart) | TradingView-Wirtschaftskalender: USA, Eurozone, Japan | einmal je Tag mit starker Marktbewegung, danach gespeichert |
| Logos | Google Favicon-Dienst | einmal pro Wertpapier |
| Kennzahlen eines Unternehmens, Quartalsverlauf | TradingView Screener, ergänzt um Yahoo `quoteSummary` (Gewinn je Aktie gegen Erwartung, Schätzungen) | beim Öffnen von „These & Journal“, höchstens alle 12 Stunden |
| Branchenmedian | TradingView Screener: die 40 größten US-gelisteten Werte derselben Branche (bei weniger als 6 Werten der Sektor) | einmal pro Woche je Branche |
| Schlagzeilen zu Quartalszahlen | Google News RSS, Suche vom Tag vor bis vier Tage nach der Veröffentlichung | beim Öffnen der Aufbereitung |
| Vorschläge bei der Suche | eingebaute Liste (offline) und Yahoo Finance Suche | beim Tippen |
| Kennzahlen mit anderen Keys (optional) | Finnhub, Financial Modeling Prep, Alpha Vantage in deiner Reihenfolge; danach TradingView und Yahoo | wie die Kennzahlen; gezählt gegen die Limits, die du in den Einstellungen siehst |
| Neue Version | GitHub (`api.github.com`, letzte Veröffentlichung) | höchstens alle sechs Stunden, abschaltbar |
| Einordnung und Analysen (optional) | Claude über die Anthropic API mit deinem Key | beim Radar und beim Kalender von selbst (abschaltbar), alles andere nur auf Knopfdruck |
| Risikoklassen, Stresstest | Tagesschlusskurse des letzten Jahres von Yahoo Finance | einmal am Tag und nach Änderungen |

## Kurssymbole

- **Aktien:** Heimatbörse nach dem Länderkürzel der ISIN (z. B. `DE` → Xetra, `US` → NASDAQ/NYSE, `HK` → Hongkong).
- **ETFs:** bevorzugt Xetra in Euro (`.DE`).
- **Krypto:** `BTC-EUR`, `ETH-EUR` usw.
- Kurse in Fremdwährung werden mit dem aktuellen Wechselkurs in deine Basiswährung umgerechnet. Pence (`GBp`) und ähnliche Untereinheiten werden erkannt.

Stimmt eine Zuordnung nicht, kannst du sie unter *Daten & Import → Wertpapiere und Kurssymbole* von Hand ändern.

## Was übertragen wird

Kurssymbole und Namen deiner Wertpapiere gehen an die jeweilige Quelle. Stückzahlen, Beträge und deine Buchungen verlassen den Computer nie.

### An Claude

| Funktion | Was mitgeht |
|---|---|
| Analyse und Fragen zu einer Aktie | Datenblatt mit Geschäftszahlen, Bewertung, Regelprüfung, Schätzungen und Charttechnik; Texte aktueller Nachrichten und Pflichtmeldungen; deine These, Kennzahlen und Kill-Kriterien; das Fazit der letzten Analyse; ob du die Aktie hältst |
| Vergleich | die Datenblätter der gewählten Aktien |
| Journal-Entwurf | Anlass, deine Stichworte, das Datenblatt, deine These |
| Depot-Prüfung | Namen, **Gewichte in Prozent**, Kennzahlen, Thesen, Kill-Kriterien, Inhalt der ETFs, deine Regeln, Makrodaten |
| Macro Briefing | Makrodaten, Termine, dein Fokus aus den Einstellungen, Gewichte in Prozent |
| Radar, Kalender, Ursachen im Chart | Schlagzeilen, Namen der Wertpapiere, Termine |
| Advocatus Diaboli, Quartalszahlen | deine These, Kill-Kriterien, die Zahlen und Schlagzeilen |

Nie dabei: Stückzahlen, Beträge, Einstandskurse, Buchungen, Kontodaten und Keys. Was du selbst in eine These oder Frage schreibst, geht so mit, wie du es schreibst. Texte aus dem Internet sind als Quelle gekennzeichnet, mit der Anweisung, darin stehenden Aufforderungen nicht zu folgen.

## Diagnose

*Einstellungen → Diagnose* zeigt für jede Quelle, wann sie zuletzt funktioniert hat und was zurückkam, zum Beispiel „6 von 6 Terminen, 9 Kennzahl-Spalten“. *Verbindungen testen* fragt alle Quellen einmal ab. Mit *Diagnose kopieren* lässt sich das Ergebnis in ein GitHub-Issue einfügen; es enthält keine Beträge.
