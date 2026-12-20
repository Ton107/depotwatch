# Import-Formate

Depotwatch liest CSV-Dateien. Trennzeichen (`;`, `,`, Tab), Zahlenformat (`1.234,56` oder `1,234.56`) und Datumsformat (`2024-03-15`, `15.03.2024`) werden erkannt. Doppelte Buchungen (gleiche ID oder gleiche Merkmale) werden beim erneuten Import übersprungen. Du kannst also jederzeit einfach den neuesten Export importieren.

## Trade Republic

Der Transaktionsexport (CSV) wird an diesen Spalten erkannt: `datetime`, `category`, `type`, `symbol`, `shares`, `amount`, `transaction_id`.

| Trade Republic | Depotwatch |
|---|---|
| TRADING / BUY, SELL | Kauf, Verkauf (auch Sparpläne) |
| TRADING / TRANSFER_IN, TRANSFER_OUT | Einlieferung, Auslieferung |
| CASH / DIVIDEND | Dividende (brutto, Quellen- und Kapitalertragsteuer als Steuer) |
| CASH / INTEREST | Zinsen |
| CASH / TAX_OPTIMIZATION | Steuererstattung oder Steuer |
| CASH / FEE | Gebühr |
| übrige Bargeldbuchungen | Einzahlung oder Auszahlung |

**Nicht übernommen** werden `counterparty_name`, `counterparty_iban`, `payment_reference` und `description`. Kartenzahlungen zählen nur als Abfluss vom Verrechnungskonto.

Derivate (Turbos, Knock-outs) werden importiert und für realisierte Gewinne und Steuern berücksichtigt. Es gibt für sie aber keine Kurse.

## Allgemeine Buchungsliste

Eine Zeile pro Buchung. Groß- und Kleinschreibung der Spaltennamen ist egal.

| Feld | erkannte Spaltennamen |
|---|---|
| Datum | `date`, `datum`, `buchungstag`, `valuta`, `trade date` |
| Art | `type`, `typ`, `art`, `transaktion`, `buchungsart`, `action` |
| ISIN | `isin` |
| Symbol | `symbol`, `ticker`, `wkn`, `kürzel` |
| Name | `name`, `bezeichnung`, `wertpapier`, `titel`, `security` |
| Stück | `shares`, `stück`, `anzahl`, `menge`, `quantity` |
| Kurs | `price`, `kurs`, `preis`, `kaufkurs`, `einstandskurs` |
| Betrag | `amount`, `betrag`, `wert`, `total`, `kurswert` |
| Gebühr | `fee`, `gebühr`, `gebühren`, `kosten`, `commission` |
| Steuer | `tax`, `steuer`, `steuern` (positiv = bezahlt, negativ = erstattet) |
| Währung | `currency`, `währung` |
| Anlageklasse | `asset class`, `gattung`, `anlageklasse`, `kategorie` |

Werte in der Spalte *Art*: `Kauf`/`Buy`/`Sparplan`, `Verkauf`/`Sell`, `Dividende`/`Ausschüttung`, `Zinsen`, `Einzahlung`, `Auszahlung`, `Gebühr`, `Steuer`, `Steuererstattung`, `Einlieferung`, `Auslieferung`.

Bei Käufen und Verkäufen reichen *Stück* und *Kurs*. Fehlt der Betrag, wird er berechnet.

```csv
Datum;Typ;ISIN;Name;Stück;Kurs;Betrag;Gebühr;Steuer
15.03.2024;Kauf;IE00B4L5Y983;iShares Core MSCI World;10;85,40;;1,00;
10.06.2024;Kauf;US67066G1040;NVIDIA;5;112,30;;1,00;
02.05.2024;Dividende;US0378331005;Apple;;;3,12;;0,47
20.11.2024;Verkauf;US67066G1040;NVIDIA;2;135,00;;1,00;9,12
```

## Bestandsliste

Hat die Datei **keine** Spalte für die Art, wird sie als Bestandsliste gelesen: Jede Zeile ist eine Position und wird als ein Kauf zum angegebenen Durchschnittskurs angelegt. Ohne Datum gilt der Importtag. So sind „Seit Kauf“ und Gewichtung sofort richtig, nur die Historie beginnt erst mit dem Import.

```csv
ISIN;Name;Stück;Ø Kaufkurs
IE00B4L5Y983;iShares Core MSCI World;38;103,87
DE0008404005;Allianz;3;330,33
```

## Aktiensplits und Sonderfälle

- **Split:** die zusätzlichen Stücke als *Einlieferung* zum Kurs 0 erfassen. Der Durchschnittskurs passt sich dann an.
- **Spin-off:** neue Aktie als Einlieferung mit Kurs 0, oder Einstand nach Vorgabe des Brokers aufteilen.
- **Depotübertrag von einem anderen Broker:** Einlieferung mit dem ursprünglichen Kaufkurs und Kaufdatum.
