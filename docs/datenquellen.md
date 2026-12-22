# Datenquellen

Depotwatch nutzt frei erreichbare Schnittstellen. Sie sind **nicht offiziell dokumentiert** und können sich ändern. Wenn eine Quelle ausfällt, zeigt die App den letzten bekannten Stand und sagt das dazu.

| Was | Quelle | Häufigkeit |
|---|---|---|
| Kurse, Charts, Wechselkurse | Yahoo Finance (`query1.finance.yahoo.com/v8/finance/chart`) | alle 2 Minuten (einstellbar) |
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
| Kennzahlen mit eigenem API-Key (optional) | Finnhub, Financial Modeling Prep, EODHD, Alpha Vantage in deiner Reihenfolge; danach TradingView und Yahoo | wie die Kennzahlen; gezählt gegen die Limits, die du in den Einstellungen siehst |
| Neue Version | GitHub (`api.github.com`, letzte Veröffentlichung) | höchstens alle sechs Stunden, abschaltbar |
| Einordnung (optional) | Anthropic API mit deinem Key | beim Radar, beim Kalender und auf Knopfdruck beim Advocatus Diaboli und bei der Zusammenfassung von Quartalszahlen |
| Risikoklassen, Stresstest | Tagesschlusskurse des letzten Jahres von Yahoo Finance | einmal am Tag und nach Änderungen |

## Kurssymbole

- **Aktien:** Heimatbörse nach dem Länderkürzel der ISIN (z. B. `DE` → Xetra, `US` → NASDAQ/NYSE, `HK` → Hongkong).
- **ETFs:** bevorzugt Xetra in Euro (`.DE`).
- **Krypto:** `BTC-EUR`, `ETH-EUR` usw.
- Kurse in Fremdwährung werden mit dem aktuellen Wechselkurs in deine Basiswährung umgerechnet. Pence (`GBp`) und ähnliche Untereinheiten werden erkannt.

Stimmt eine Zuordnung nicht, kannst du sie unter *Daten & Import → Wertpapiere und Kurssymbole* von Hand ändern.

## Was übertragen wird

Kurssymbole und Namen deiner Wertpapiere gehen an die jeweilige Quelle. Stückzahlen, Beträge und deine Buchungen verlassen den Computer nie. An Claude gehen Schlagzeilen, Namen der Wertpapiere und Termine, beim Advocatus Diaboli zusätzlich deine These und deine Kill-Kriterien.

## Diagnose

*Einstellungen → Diagnose* zeigt für jede Quelle, wann sie zuletzt funktioniert hat und was zurückkam, zum Beispiel „6 von 6 Terminen, 9 Kennzahl-Spalten“. *Verbindungen testen* fragt alle Quellen einmal ab. Mit *Diagnose kopieren* lässt sich das Ergebnis in ein GitHub-Issue einfügen; es enthält keine Beträge.
