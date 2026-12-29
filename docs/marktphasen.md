# Marktphasen im Chart

Depotwatch markiert in Charts ab „1M“ die großen Bewegungen am Markt als Zeitspanne, zusammen mit dem Grund und dem, was dein Depot in dieser Zeit gemacht hat. Diese Seite erklärt, was du siehst, wann eine Phase erscheint und woher die Gründe kommen.

## Was du siehst

- **Balken und Name unter dem Chart:** Der Balken zeigt den Zeitraum. Rot heißt, der Markt ist gefallen, grün, er ist gestiegen.
- **Zahl unter dem Namen:** das Ergebnis deines Depots in dieser Zeit, ohne neu investiertes Geld. Bei Einzelwerten ist es die Kursentwicklung. Hat eine Phase schon vor dem gezeigten Zeitraum begonnen, steht die Zahl nur in der Liste darunter, weil der Chart dann nur einen Teil zeigt.
- **Farbige Fläche:** in „Rendite“ und bei Einzelwerten. In „Wert“ enthält die Linie auch dein neu eingezahltes Geld und kann deshalb mitten in einer Verlustphase steigen. Dort bleibt der Chart ruhig, und der Abschnitt färbt sich erst, wenn du auf seinen Namen zeigst.
- **Liste „Was den Chart bewegt hat“:** der Grund, die Positionen, die am meisten gekostet oder gebracht haben, und ein Hinweis, wenn die Linie nur wegen neuer Käufe gegen das Ergebnis läuft.

## Wann eine Phase erscheint

1. **Es gibt einen bekannten Grund.** Entweder steht die Phase in der eingebauten Liste (unten), oder der Vergleichsindex ist um mindestens 7 % gefallen und die Schlagzeilen dieser Zeit drehen sich klar um ein Thema (mindestens ein Viertel aller Titel und deutlich mehr als das nächste Thema).
2. **Die Bewegung war wirklich groß.** Der Vergleichsindex muss sich in deiner Basiswährung um mindestens 4,5 % bewegt haben oder dein Depot um mindestens 7 %. Bei Schocks von ein bis zwei Tagen reichen 1,8 % im Index oder 3 % im Depot.
3. **Markt und Depot liefen in dieselbe Richtung.** Der Index muss mindestens 1,5 % mitgegangen sein und dein Depot mindestens 2 % (bei Schocks 0,5 % und 1 %). Fällt nur eine deiner Positionen, während der Markt ruhig bleibt, erklärt ein Marktgrund nichts, und es erscheint keine Phase. Dasselbe gilt für eine Rally, die an deinem Depot vorbeiging. Im Chart eines Einzelwerts zählt dessen eigene Bewegung (ab 12 %, bei Schocks 5 %), und der Index muss mitgelaufen sein.
4. **Sie passt in den Zeitraum.** Je nach Zeitraum erscheinen zwei bis sechs Phasen, die stärksten zuerst. Ein Abverkauf zählt dabei mehr als eine gleich große Erholung. Phasen überlappen sich nie.

Anfang und Ende rücken auf das tatsächliche Hoch und Tief deines Vergleichsindex, höchstens fünf Tage neben das Datum in der Liste.

## Einzelne Tage

Neben den Phasen stehen wenige einzelne Tage, und nur mit einem Grund:

- **Quartalszahlen** einer Position, die den Tag bestimmt hat
- **Zinsentscheide von Fed, EZB und Bank of Japan**, wenn sich der Zins geändert hat und die Richtung passt (höher bei fallendem, niedriger bei steigendem Markt)
- **US-Inflation, US-Arbeitsmarkt, US-Wachstum und die Inflation der Eurozone**, wenn der Wert deutlich von der Erwartung abwich und zur Bewegung passt
- **eine einzelne Position**, die sich um mindestens 8 % bewegt und den größten Teil der Depotbewegung ausgemacht hat

Daten aus kleineren Märkten wie Großbritannien, wie erwartet veröffentlichte Daten und starke Tage ohne erkennbaren Grund werden nicht markiert. Der Kalender zeigt diese Termine weiterhin.

## Eingebaute Liste

Eckdaten sind Schlusskurse des S&P 500. Die Liste steht in [`src/core/phases.js`](../src/core/phases.js); Ergänzungen und Korrekturen sind willkommen.

| Zeitraum | Phase |
|---|---|
| 9. Okt. 2007 bis 9. März 2009 | Finanzkrise |
| 17. bis 25. Aug. 2015 | China-Sorgen |
| 20. Sept. bis 24. Dez. 2018 | Zinsen und Handelsstreit |
| 19. Feb. bis 23. März 2020 | Corona-Crash |
| 23. März bis 8. Juni 2020 | Erholung nach Corona |
| 3. Jan. bis 12. Okt. 2022 | Ukraine-Krieg und Zinswende |
| 8. bis 15. März 2023 | Bankenbeben |
| 31. Juli bis 27. Okt. 2023 | Hohe Zinsen |
| 16. Juli bis 5. Aug. 2024 | Yen-Schock |
| 18. Dez. 2024 | Fed bremst Zinshoffnung |
| 27. Jan. 2025 | DeepSeek-Schock |
| 19. Feb. bis 8. Apr. 2025 | Zoll-Schock |
| 8. Apr. bis 12. Mai 2025 | Zollpause |
| 10. Okt. 2025 | Neue China-Zölle |
| 29. Okt. bis 20. Nov. 2025 | Zweifel an KI-Bewertungen |
| 20. Jan. 2026 | Grönland-Zölle |
| 28. Jan. bis 5. Feb. 2026 | KI-Schock für Software (nur bei Software-Aktien) |
| 27. Feb. bis 30. März 2026 | Iran-Krieg |
| 30. März bis 16. Apr. 2026 | Waffenruhe im Iran-Krieg |
| 22. Juni bis 29. Juli 2026 | KI-Abverkauf im Sommer |
| 29. Juli bis 7. Aug. 2026 | Erholung der KI-Werte |
| 6. Okt. bis 20. Nov. 2026 | KI-Abverkauf und Nvidia-Krise |
| 20. Nov. bis 1. Dez. 2026 | Huang zurück bei Nvidia |
| 1. bis 15. Dez. 2026 | Zinssorgen in den USA |
| 15. bis 18. Dez. 2026 | KI-Rally vor Weihnachten |

### Quellen zu 2024 bis 2026

- Yen-Schock: [S&P Global](https://www.spglobal.com/market-intelligence/en/news-insights/articles/2024/8/us-stocks-primed-for-renewed-bull-run-after-early-august-volatility-83081505)
- DeepSeek, Zölle, Zollpause: [Yahoo Finance, Jahresrückblick 2025](https://finance.yahoo.com/news/trump-20-stocks-soar-again-gold-hits-records-ai-boom-rolls-on--yahoo-finances-2025-year-in-review-110012895.html)
- China-Zölle Oktober 2025: [Fortune](https://fortune.com/2025/10/11/stocks-worst-day-since-april-sp-500-liberation-day-trade-war/)
- KI-Bewertungen November 2025: [Nasdaq](https://www.nasdaq.com/articles/november-2025-review-and-outlook)
- Grönland: [Yahoo Finance](https://finance.yahoo.com/news/stock-market-today-jan-20-223639262.html)
- Software: [Yahoo Finance](https://finance.yahoo.com/news/us-software-stocks-tumble-sparks-110304896.html)
- Iran-Krieg und Erholung: [CNBC](https://www.cnbc.com/amp/2026/05/07/iran-war-stock-market.html), [Deutsche Börse](https://live.deutsche-boerse.com/nachrichten/aktien-2026-die-indizes-zeigen-nur-die-halbe-wahrheit)
- KI-Abverkauf im Sommer: [Titan](https://www.titan.com/resources/article/q3-2026-investor-letter), [FA Magazine](https://www.fa-mag.com/news/citadel-snaps-up-ai-stocks-from-situational-awareness-amid-rout-87931.html)
- Herbst 2026: [Halo, Jahresrückblick 2026](https://haloinvesting.com/journal/2026-year-in-review-navigating-market-volatility-and-defined-outcomes/), [Quartz zu Nvidia](https://qz.com/nvidias-whiplash-weeks-what-caused-the-chipmakers-selloff-and-whats), [CNBC](https://www.cnbc.com/2026/11/23/anthropic-nvidia-shares.html)
- Dezember 2026: [Savingtoinvest zur Fed](https://savingtoinvest.com/stock-market-volatility-now-is-not-time/), [Weekly Market Review](https://theglassdesk.substack.com/p/weekly-market-review-dec-18-2026)

Eine Phase nennt den Grund, der in den Marktberichten der Zeit vorne stand. Das ist eine Einordnung im Nachhinein, kein Beweis, und sagt nichts über künftige Kurse.
