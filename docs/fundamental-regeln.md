# Fundamental-Check, Bewertung und Szenarien

<!-- Diese Datei schreibt `npm run docs` aus dem Code. Änderungen gehören nach src/core/quality.js oder scripts/rules-doc.js. -->

Depotwatch prüft Aktien nach festen Regeln mit festen Schwellen. Kein Teil davon ist das Urteil einer KI. Ein Klick auf eine Zeile im Fundamental-Check zeigt jede Regel mit deinem Wert, dem Grund und der Schwelle. Das Ergebnis ordnet ein, es ist keine Empfehlung.

## Der Fundamental-Check

Jede Regel ergibt **gut**, **mittel**, **Achtung** oder **schwach**. Fehlen die Zahlen für eine Regel, zählt sie nicht mit, deshalb steht dort zum Beispiel „20 von 24 gut“ oder „7 von 12 gut“.

### Wachstum

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Umsatz über mehrere Jahre** | Zeigt, ob das Geschäft über einen ganzen Zyklus wächst und nicht nur in einem guten Jahr. | Gut ab 10 % im Jahr, mittel ab 4 %, Achtung ab 0 %, darunter schwach. |
| **Umsatz zuletzt** | Beschleunigt oder bremst das Wachstum gerade? | Gut ab 8 %, mittel ab 2 %, Achtung ab −3 %, darunter schwach. |
| **Aus eigener Kraft**¹ | Zukäufe erhöhen den Umsatz ohne echtes Wachstum. Der Firmenwert in der Bilanz verrät sie. | Gut bis 5 % des Umsatzes, mittel bis 20 %, Achtung bis 45 %, darüber schwach. |
| **Gewinn je Aktie** | Am Ende zählt, was je Aktie ankommt, nach neuen Aktien und Zinsen. | Gut ab 10 % im Jahr, mittel ab 3 %, Achtung ab 0 %, darunter schwach. |

### Profitabilität

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Bruttomarge gegen früher**¹ | Preismacht zeigt sich zuerst in der Bruttomarge. | Gut ab 1 Punkt über dem Mittel, mittel bis 2 Punkte darunter, Achtung bis 5 Punkte darunter, sonst schwach. |
| **Operative Marge**¹ | Was vom Umsatz nach allen laufenden Kosten bleibt. | Gut ab 20 %, mittel ab 10 %, Achtung ab 3 %, darunter schwach. |
| **Kapitalrendite (ROIC)**¹ | Wachstum schafft nur Wert, wenn das eingesetzte Kapital mehr verdient, als es kostet, grob 8 bis 9 %. | Gut ab 15 %, mittel ab 8 %, Achtung ab 4 %, darunter schwach. |
| **Eigenkapitalrendite** (nur Banken und Versicherer) | Die wichtigste Zahl für Banken und Versicherer. | Gut ab 12 %, mittel ab 8 %, Achtung ab 4 %, darunter schwach. |

### Cashflow

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Gewinn wird zu Geld**¹ | Gewinne, die nicht als Geld ankommen, sind ein Warnzeichen. | Gut ab 80 % des Gewinns, mittel ab 50 %, Achtung ab 20 %, darunter schwach. |
| **Cashflow-Marge**¹ | So viel vom Umsatz bleibt nach allen Investitionen frei. | Gut ab 15 %, mittel ab 5 %, Achtung ab 0 %, darunter schwach. |
| **Investitionslast**¹ | Wie viel des operativen Geldes fließt sofort wieder in Fabriken und Rechenzentren? | Gut bis 50 % des operativen Cashflows, mittel bis 80 %, Achtung bis 110 %, darüber schwach. |
| **Aktien als Lohn**¹ | Vergütung in Aktien kostet Aktionäre Geld, steht aber nicht im Cashflow. | Gut bis 3 % vom Umsatz, mittel bis 8 %, Achtung bis 15 %, darüber schwach. |

### Bilanz

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Verschuldung**¹ | Wie viele Jahre Betriebsergebnis kosten die Schulden nach Abzug der Kasse? | Gut bis 1-mal EBITDA, mittel bis 2,5, Achtung bis 4, darüber schwach. |
| **Zinsdeckung**¹ | Wie oft verdient das operative Ergebnis die Zinsen? | Gut ab 8-fach, mittel ab 4, Achtung ab 2, darunter schwach. |
| **Kurzfristige Zahlungsfähigkeit**¹ | Reicht das kurzfristige Vermögen für die Rechnungen der nächsten zwölf Monate? | Gut ab 1,5, mittel ab 1, Achtung ab 0,8, darunter schwach. |
| **Eigenkapitalquote gegen früher** (nur Banken und Versicherer) | Bei Banken und Versicherern zählt, ob der Puffer schrumpft. | Gut ab dem Mittel der Vorjahre, mittel bis 10 % darunter, Achtung bis 25 % darunter, sonst schwach. |
| **Aktienzahl** | Neue Aktien verwässern deinen Anteil, Rückkäufe erhöhen ihn. | Gut, wenn die Zahl um mindestens 0,5 % im Jahr sinkt, mittel bis +1 %, Achtung bis +4 %, darüber schwach. |

### Frühwarnung

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Vorräte gegen Umsatz**¹ | Vorräte, die schneller wachsen als der Umsatz, sind oft unverkaufte Ware. | Gut bis 5 Punkte schneller als der Umsatz, mittel bis 15, Achtung bis 30, darüber schwach. |
| **Forderungen gegen Umsatz**¹ | Forderungen, die schneller wachsen als der Umsatz, sind Rechnungen, die Kunden noch nicht bezahlt haben. | Gut bis 5 Punkte schneller als der Umsatz, mittel bis 15, Achtung bis 30, darüber schwach. |
| **Gewinn ohne Geldzufluss**¹ | Liegt der Gewinn weit über dem operativen Cashflow, lohnt ein genauer Blick in die Bilanz. | Gut, wenn der operative Cashflow den Gewinn deckt, mittel bis 5 % der Bilanzsumme darunter, Achtung bis 10 %, sonst schwach. |

### Erwartungen

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Erwartetes Wachstum** | Was Analysten für das laufende Geschäftsjahr erwarten. | Gut ab 10 %, mittel ab 4 %, Achtung ab 0 %, darunter schwach. |
| **Schätzungen im Trend** | Steigende Gewinnschätzungen gehen steigenden Kursen oft voraus, fallende auch. | Gut ab +2 %, mittel bis −2 %, Achtung bis −8 %, darunter schwach. |
| **Trefferquote** | Wie oft lag der Gewinn über der Erwartung? | Gut ab 75 % der Berichte, mittel ab 50 %, darunter Achtung. |

### Bewertung

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Gegen die eigene Geschichte** | Vergleicht die Bewertung mit den letzten Jahren derselben Firma. | Gut, wenn die Aktie in höchstens 35 % der Monate günstiger war, mittel bis 65 %, Achtung bis 85 %, darüber schwach. |
| **Cashflow-Rendite**¹ | Der freie Cashflow im Verhältnis zum Börsenwert, vergleichbar mit einem Zins. | Gut ab 5 %, mittel ab 2,5 %, Achtung ab 1 %, darunter schwach. |
| **Eingepreistes Wachstum**¹ | Rechnet zurück, wie schnell der Cashflow wachsen muss, damit der Kurs gerechtfertigt ist. | Gut, wenn der Kurs nicht mehr verlangt, als Vergangenheit und Schätzungen ergeben, mittel bis 5 Punkte mehr, Achtung bis 12, darüber schwach. |

### Dividende

| Regel | Warum sie zählt | Schwellen |
|---|---|---|
| **Dividende gedeckt** | Eine Dividende ist nur sicher, wenn sie aus dem laufenden Geld kommt. | Gut bis 60 %, mittel bis 90 %, Achtung bis 110 %, darüber schwach. |
| **Dividendenwachstum** | Steigende Ausschüttungen zeigen Vertrauen in die eigenen Gewinne. | Gut ab 5 % im Jahr, mittel ab 0 %, Achtung ab −10 %, darunter schwach. |

¹ Gilt nicht für Banken und Versicherer: Umsatz, Schulden und Cashflow bedeuten dort etwas anderes. Für sie zählen Eigenkapitalrendite, Eigenkapitalquote, Kurs-Buchwert-Verhältnis und die Dividende im Verhältnis zum Gewinn.

**Der Bereich als Ganzes** ist schwach, wenn mindestens die Hälfte seiner Regeln schwach ist, steht auf Achtung, sobald eine Regel schwach ist oder mindestens die Hälfte auf Achtung steht, und ist gut, wenn mindestens die Hälfte gut ist.

## Deine Kriterien

Daneben prüft Depotwatch jede Aktie gegen deine eigene Liste. Der Vorschlag am Anfang sucht starke Unternehmen, die aus eigener Kraft wachsen und abverkauft sind:

- Umsatzwachstum je Jahr (bis 5 Jahre): mindestens 8 %
- Umsatzwachstum (12 Monate): mindestens 5 %
- Zugekauft: Firmenwert-Zuwachs in 3 Jahren zum Umsatz: höchstens 15 %
- Rendite auf das eingesetzte Kapital (ROIC): mindestens 12 %
- Cashflow-Marge: mindestens 10 %
- Nettoverschuldung zu EBITDA: höchstens 2
- Abstand zum 52-Wochen-Hoch: höchstens −15 %
- Bewertung gegen die eigene Geschichte (0 = günstig, 100 = teuer): höchstens 50 von 100

Unter *Fundamental → Deine Kriterien → Bearbeiten* änderst du Kennzahl, Richtung und Schwelle. Die Liste gilt für die Aufstellung, die Unternehmensseiten und die Ideen.

## F-Score

Die neun Ja-Nein-Fragen von Joseph Piotroski zum letzten Geschäftsjahr: Gewinn, operativer Cashflow, steigende Gesamtkapitalrendite, Cashflow über dem Gewinn, Verschuldungsgrad nicht gestiegen, Zahlungsfähigkeit gestiegen, keine neuen Aktien, Bruttomarge gestiegen, Kapitalumschlag gestiegen. Er erscheint ab sieben beantwortbaren Fragen und nicht für Banken und Versicherer.

## Wie die Kennzahlen gerechnet werden

- **Zwölf Monate:** die Summe der letzten Berichte (vier Quartale oder zwei Halbjahre). Am Ende eines Geschäftsjahres zählt der Jahresabschluss.
- **Freier Cashflow:** operativer Cashflow minus Investitionen.
- **ROIC:** operatives Ergebnis nach Steuern, geteilt durch Eigenkapital plus Schulden minus Kasse im Mittel aus Anfang und Ende. Steuersatz aus der Gewinnrechnung, höchstens 35 %, sonst 25 %.
- **Nettoschulden:** Finanzschulden minus Kasse und kurzfristige Anlagen.
- **Wachstum je Jahr:** über fünf Jahre, bei kürzerer Geschichte über die vorhandenen, mindestens zwei.
- **Aktiensplits** werden herausgerechnet, auch wenn alte Berichte die Aktienzahl schon in einer Zwischenstufe nennen.
- **Bereinigter Gewinn:** Reicht er weit genug zurück, rechnet das KGV durchgehend damit, sonst durchgehend mit dem ausgewiesenen. Beide werden nie in einer Reihe gemischt; die Seite sagt, welcher gilt.

Depotwatch prüft auch die Daten selbst: Ergeben die Quartale zusammen nicht den Jahresabschluss, reichen die Zahlen zu wenig weit zurück oder ist der letzte Bericht überfällig, steht das unter *Hinweise zu den Daten*.

## Gegen die eigene Geschichte

Für jedes Monatsende der letzten zehn Jahre rechnet Depotwatch die Bewertung aus dem damaligen Kurs und den Zahlen, die **an diesem Tag schon veröffentlicht** waren. „In 20 % der Monate war die Aktie günstiger bewertet“ heißt: Heute ist sie günstiger als in vier von fünf Monaten. Dafür braucht es mindestens 24 Monate. Verglichen wird mit dem KGV; schreibt das Unternehmen zu oft Verlust, mit EV/Umsatz, bei Banken und Versicherern mit dem Kurs-Buchwert-Verhältnis.

## Was der Kurs voraussetzt

Die Rechnung läuft rückwärts: Welches Wachstum des freien Cashflows über 10 Jahre steckt im heutigen Unternehmenswert? Grundlage sind der Umsatz der letzten zwölf Monate mal die übliche Cashflow-Marge (Median der letzten fünf Jahre), 9 % Renditeanspruch und danach 2,5 % ewiges Wachstum. Alle drei Annahmen kannst du ändern.

## Szenarien

Kurs in 5 Jahren = Umsatz × Wachstum × Nettomarge ÷ Aktienzahl × KGV. Die Startwerte sind absichtlich nüchtern:

- **Wachstum:** die Schätzung der Analysten für die nächsten zwölf Monate gegen die letzten zwölf, danach nähert es sich dem bisherigen Wachstum an, höchstens 10 % im Jahr.
- **Marge:** zwischen der heutigen und der üblichen der letzten Jahre, nicht über den Schätzungen.
- **KGV:** Hohe übliche Werte rücken auf halbem Weg an 18 heran, etwa das langjährige Mittel des Marktes.
- **Bär und Bulle:** weniger und mehr Wachstum, dazu die schwachen und starken Werte aus der Geschichte.

Jede Zahl lässt sich ändern, auch die Gewichte (Start: 25, 50, 25 %). Dividenden sind nicht enthalten. Claude kann eigene Annahmen vorschlagen; den Kurs rechnet immer Depotwatch.

## Zahlenprüfung der Texte von Claude

Claude deutet, Depotwatch rechnet. Nach jeder Antwort vergleicht Depotwatch jede Zahl im Text mit den Zahlen, die Claude bekommen hat, mit Spielraum für Rundungen. Was sich nicht findet, ist unterstrichen. Das entdeckt erfundene und selbst gerechnete Zahlen. Es erkennt nicht, ob ein Satz inhaltlich stimmt oder ob eine richtige Zahl am falschen Platz steht.

## Messbare Kill-Kriterien

Kriterien mit Kennzahl, Richtung und Schwelle prüft Depotwatch nach neuen Zahlen selbst, im Depot und für beobachtete Aktien mit einer These. Beispiele: „Bruttomarge unter 60 %“, „Umsatzwachstum zwei Quartale in Folge unter 20 %“, „ROIC zwei Jahre in Folge unter 15 %“, „Nettoverschuldung über das 2,5-Fache des EBITDA“, „KGV über 50“, „Kurs unter 120 €“.

Die Regeln stehen in [`quality.js`](../src/core/quality.js), die Bewertung in [`valuation.js`](../src/core/valuation.js), die Zahlenprüfung in [`verify.js`](../src/core/verify.js).
