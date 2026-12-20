# Radar-Regeln

Das Radar soll dich nicht bei jeder Schlagzeile nervös machen. Es ist für Anleger mit einem Horizont von **zwei Jahren und mehr** gebaut. „Neu bewerten“ heißt: Hier ist etwas passiert, das die Grundlage deiner These verändern kann.

## Zwei Schritte

1. **Merkmale bestimmen.** Jede Schlagzeile bekommt vier feste Merkmale:
   - **typ**: `fundamental` (Zahlen, Prognose, Management, Übernahme, Recht, Produkt) oder `kurs`, `markt`, `analyst`, `sonstiges`
   - **bezug**: `direkt` (es geht um genau dieses Unternehmen) oder `indirekt` (Branche, Wettbewerber, Markt)
   - **faktisch**: Ist es passiert, oder ist es Gerücht, Erwartung, Spekulation?
   - **gewicht**: `hoch` nur bei Ereignissen, die den Wert des Unternehmens auf Jahre verändern können

   Ohne API-Key erledigen das feste Schlüsselwort-Regeln (`src/core/radar.js`, `keywordTag`). Mit Key bestimmt Claude die Merkmale nach einer festen Anleitung.

2. **Status nach festen Regeln.** Aus den Merkmalen aller Schlagzeilen einer Position:

| Regel | Bedingung | Status |
|---|---|---|
| `severe-confirmed` | fundamental, direkt, faktisch, Gewicht hoch | **Neu bewerten** |
| `severe-open` | fundamental, direkt, Gewicht hoch, aber noch nicht bestätigt | Beobachten |
| `severe-sector` | fundamental, Gewicht hoch, aber nur indirekt | Beobachten |
| `noise` | nur Kurs, Markt oder Analysten | Nur Rauschen |
| `routine` | sonstige fundamentale Nachrichten ohne hohes Gewicht | Ruhig |
| `no-news` | keine Schlagzeilen | Ruhig |

## Was als „hohes Gewicht“ gilt

Ohne Claude erkennt das Radar unter anderem: Gewinnwarnung oder gesenkte Prognose, Insolvenz, Bilanzbetrug und Short-Seller-Berichte, Ermittlungen, Abgang von CEO oder CFO, Übernahme, Zerschlagung, Kapitalerhöhung, gestrichene Dividende, Exportverbote, große Rückrufe, gescheiterte Zulassungen oder Studien, Verlust des größten Kunden, Milliardenstrafen.

Wörter wie *könnte*, *plant*, *prüft*, *erwägt*, *Bericht zufolge* oder ein Fragezeichen machen eine Schlagzeile zur Spekulation.

**Nicht** hoch: Kursziele, Quartalszahlen im Rahmen der Erwartungen, Kursbewegungen, Marktkommentare, normale Produktneuheiten.

## Stabilität

Die Merkmale werden pro Schlagzeile gespeichert. Prüfst du am selben Tag erneut, ändern sich nur Ergebnisse, zu denen neue Schlagzeilen gekommen sind. Gleiche Schlagzeilen bringen immer dasselbe Ergebnis.
