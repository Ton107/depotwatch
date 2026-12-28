# Risikoklassen, Zielaufteilung, Entscheidungs-Check und Swing-Trades

Depotwatch rechnet nach festen, nachvollziehbaren Regeln. Alles hier ist eine grobe Einordnung aus vergangenen Kursen, keine Prognose und keine Anlageberatung.

## Risikoklassen

Jede Position bekommt eine von fünf Klassen:

| Klasse | Name | typisch |
|---|---|---|
| 1 | Basis | breite Welt- und Index-ETFs, Anleihen, Geldmarkt |
| 2 | Kern | solide Einzelwerte, Branchen-ETFs mit mittlerer Schwankung |
| 3 | Wachstum | Wachstums- und Zykluswerte |
| 4 | Offensiv | stark schwankende Werte, Halbierungen sind möglich |
| 5 | Spekulativ | Krypto, Hebelprodukte, extrem schwankende Werte |

### Automatische Einstufung

Grundlage sind die Tagesschlusskurse des letzten Jahres in der Basiswährung (mindestens 60 Handelstage):

1. **Schwankung** (annualisierte Volatilität der Tagesrenditen, 252 Handelstage, bei Krypto 365 Tage):
   unter 17 % → 1, 17–27 % → 2, 27–40 % → 3, 40–60 % → 4, ab 60 % → 5.
2. **Größter Rückgang** im letzten Jahr von −50 % oder mehr: eine Klasse höher.
3. **Untergrenzen nach Art:** Einzelaktien mindestens Klasse 2, Kryptowährungen immer 5, Derivate und gehebelte oder Short-ETFs immer 5. Breite Index-ETFs mit weniger als 20 % Schwankung landen in Klasse 1.
4. **Ohne Kursdaten** wird vorläufig nach Art eingestuft: Anleihen- und Geldmarkt-ETFs 1, breite ETFs 1, andere ETFs 2, Aktien 2, Krypto 5.

Die Begründung steht in der Zielaufteilung und auf jeder Positionsseite. Ein Klick auf das Klassen-Abzeichen ändert die Einstufung von Hand. „Automatisch“ stellt sie zurück.

## Anlageprofil und Zielaufteilung

Der Fragebogen in der Einrichtung hat sechs Fragen (Ziel, Anlagehorizont, Verhalten bei −30 %, verkraftbarer Verlust, Erfahrung, Notgroschen). Die Punkte ergeben ein Profil mit einem Vorschlag:

| Profil | ab Punkten | 1 Basis | 2 Kern | 3 Wachstum | 4 Offensiv | 5 Spekulativ |
|---|---|---|---|---|---|---|
| Sicherheitsorientiert | 0 | 70 % | 25 % | 5 % | 0 % | 0 % |
| Ausgewogen | 6 | 55 % | 25 % | 15 % | 5 % | 0 % |
| Wachstumsorientiert | 10 | 40 % | 25 % | 20 % | 10 % | 5 % |
| Offensiv | 14 | 25 % | 25 % | 25 % | 15 % | 10 % |
| Spekulativ | 17 | 10 % | 20 % | 30 % | 25 % | 15 % |

Bei einem Anlagehorizont unter drei Jahren ist höchstens *Ausgewogen* möglich. Die Werte sind ein Startpunkt: Du legst die Ziele selbst fest, dazu eine Toleranz (±3, ±5 oder ±10 Prozentpunkte). Optional bekommt jede Position ein eigenes Zielgewicht.

### Sparrate verteilen

Der Sparraten-Rechner verkauft nie etwas, damit keine Steuern entstehen:

1. Zuerst bekommen die Klassen Geld, die nach dem Kauf unter ihrem Ziel lägen, im Verhältnis ihrer Lücke.
2. Bleibt etwas übrig, wird es nach den Zielen verteilt.
3. Innerhalb einer Klasse folgt das Geld den Zielgewichten der Positionen, sonst dem bisherigen Mix. Eine leere Klasse bekommt die Zeile „Neue Position“.
4. Beträge unter deiner kleinsten sinnvollen Order werden mit der größten Order derselben Klasse zusammengelegt. Es wird auf ganze Euro gerundet.

Das *vollständige Rebalancing* darunter zeigt nur zur Information, was man kaufen und verkaufen müsste, um die Ziele sofort zu treffen.

## Entscheidungs-Check

Vor einem Kauf oder Verkauf prüft Depotwatch deine Regeln (*Einstellungen → Profil & Regeln*). Jede Regel lässt sich mit 0 abschalten.

| Prüfung | Kauf | Standard |
|---|---|---|
| These mit Kill-Kriterien | ohne These vor dem ersten Kauf: Stopp | |
| Gewicht danach | über der Grenze pro Einzelwert: Stopp, mit dem Betrag, der noch passt. Gilt nicht für ETFs und Fonds | 20 % |
| Risikoklasse danach | über Ziel plus Toleranz: Warnung | ±5 Pkt. |
| Radar | *Neu bewerten*: Stopp, *Beobachten*: Warnung | |
| Quartalszahlen | in weniger als n Tagen: Warnung | 5 Tage |
| Fallendes Messer | Rückgang ab x % in n Handelstagen: Warnung | −10 % in 5 Tagen |
| Rally-Bremse | Anstieg ab x % in n Handelstagen: Warnung | +15 % |
| Tranchenplan | nächste Marke noch nicht erreicht: Warnung | |
| Order und Gebühr | unter der kleinsten sinnvollen Order: Warnung | 100 €, Gebühr 1 € |

Beim Verkauf: Grund (ohne Grund: Stopp, „Bauchgefühl“: Warnung), Gewinn oder Verlust nach FIFO mit geschätzter Steuer und Sparerpauschbetrag, Krypto-Haltefrist, Quartalszahlen in Kürze, Klumpenrisiko, Risikoklasse unter Ziel.

Das Ergebnis lässt sich mit deiner Begründung ins Journal übernehmen. So siehst du später, ob die Regeln recht hatten.

## Swing-Trades

Langfristige Käufe misst Depotwatch an deiner These, Swing-Trades an Einstieg, Stop, Ziel und Risiko. Du wählst das im Entscheidungs-Check aus.

| Prüfung | Regel | Standard |
|---|---|---|
| Chance-Risiko (CRV) | (Ziel − Einstieg) ÷ (Einstieg − Stop). Unter deiner Grenze: Stopp, mit dem höchsten Einstieg, der noch passt. Nach Gebühren mehr als 10 % darunter: Warnung | 2 : 1 |
| Risiko pro Trade | Verlust am Stop samt Gebühren, gemessen am Depotwert. Über deiner Grenze: Warnung, über dem Doppelten: Stopp | 1 % |
| Abstand des Stops | weniger als eine übliche Tagesschwankung (ATR über 14 Tage): Warnung, mehr als vier: Hinweis | |
| Widerstand vor dem Ziel | Hinweis mit dem CRV bis dorthin | |
| Ziel über dem 52-Wochen-Hoch | Hinweis | |
| Auslöser | kein Satz, warum gerade jetzt: Warnung | |

Gewicht, Radar, Quartalszahlen, fallendes Messer, Rally-Bremse, Gebühr und eingetretene Kill-Kriterien gelten wie bei jedem Kauf. Risikoklasse und Geschäftszahlen sind bei einem Swing-Trade nur Hinweise, bei drei oder mehr schlechten Kennzahlen eine Warnung. Eine These verlangt Depotwatch hier nicht.

**Stückzahl.** Vorschlag = (Depotwert × Risiko pro Trade − Gebühren für Kauf und Verkauf) ÷ (Einstieg − Stop), abgerundet auf ganze Stücke und begrenzt durch deine Grenze pro Einzelwert.

**Vorschlag aus dem Chart.** Grundlage sind Zonen, an denen der Kurs in den letzten 300 Handelstagen gedreht hat.

- *Stop:* ein Viertel einer Tagesschwankung unter der nächsten Unterstützung, die 1 bis 3,5 Tagesschwankungen unter dem Einstieg liegt. Gibt es keine, zwei Tagesschwankungen darunter.
- *Ziel:* knapp unter dem nächsten Widerstand, der mindestens so weit weg ist wie der Stop. Das CRV kann dann unter deiner Regel liegen. Das ist Absicht: Ein höher geschriebenes Ziel ändert den Chart nicht. Kennt der Chart keinen solchen Widerstand, steht als Ziel der Kurs, ab dem deine Regel erfüllt ist, und das steht dabei.

**Währung.** Du gibst die Kurse in Euro ein, wie du sie beim Broker siehst, oder in der Währung der Heimatbörse. Verglichen wird mit dem umgerechneten Kurs der Heimatbörse, mit Livekursen auch vor- und nachbörslich. An deinem Handelsplatz kann der Kurs leicht abweichen.

**Meldungen** kommen einmal am Einstieg, am Stop und am Ziel. Ein Livekurs muss sich dafür bis zur nächsten Prüfung halten (etwa 15 Sekunden), damit ein einzelner Ausreißer keinen Alarm auslöst. War die App zu, vergleicht sie am nächsten Tag die Hochs und Tiefs der verpassten Tage. Ist der Einstieg erreicht und der Kurs wieder mehr als 3 % entfernt, zählt der nächste Kontakt neu.

> Depotwatch verkauft nichts. Ein Stop schützt nur, wenn er auch bei deinem Broker liegt, und auch dort nicht vor Kurslücken über Nacht.

**Stop verschieben.** Nach oben jederzeit, nach unten nur mit Begründung. Ein tiefer gesetzter Stop bleibt in der Auswertung sichtbar.

**Ergebnis in R.** 1 R ist das Risiko je Stück am Anfang (Kaufkurs − erster Stop). +2 R heißt: doppelt so viel gewonnen, wie am Stop verloren gegangen wäre.

| Ende eines Trades | wann | Plan eingehalten |
|---|---|---|
| Ziel erreicht | verkauft im letzten Zehntel der Strecke zum Ziel oder darüber | ja |
| Am Stop verkauft | höchstens 0,1 R über dem Stop | ja |
| Am nachgezogenen Stop verkauft | wie oben, Stop über dem Kaufkurs | ja |
| Unter dem Stop weiter gehalten | an einem späteren Tag als der Stop und mehr als 0,1 R darunter. Eine Kurslücke am selben Tag zählt nicht dazu | nein |
| Vor Stop und Ziel beendet | alles andere | nein |

**Buchungen** aus dem Import ordnet Depotwatch nie von selbst zu. Passt ein Kauf oder Verkauf, fragt es nach.

## Tranchenplan

Ein Budget wird auf 1 bis 10 Tranchen verteilt, ausgelöst durch **Kursmarken** (jede x % tiefer als die vorige, in der Währung der Kursnotiz) oder **Termine** (alle n Tage). Käufe ab dem Anlegen des Plans werden den Tranchen der Reihe nach zugeordnet. Ist eine Marke oder ein Termin erreicht, meldet sich Depotwatch einmal pro Tranche.

## Stresstest

Fünf grobe Szenarien auf den heutigen Depotwert:

- **Aktienmarkt −20 %:** jede Position fällt mit ihrem Beta zum Vergleichsindex (ohne verlässliches Beta: Fonds 1, Aktien 1,1, Krypto 1,6, Derivate 3).
- **US-Dollar −10 % zum Euro:** trifft in Dollar notierte Werte voll, Welt-ETFs zu etwa 70 %, US-ETFs zu etwa 95 %.
- **Krypto −50 %**, **größte Position −30 %**, **Klassen 4 und 5 −40 %**.

## Vorlagen

Thesen-Vorlagen gibt es für Qualitäts-Compounder, Wachstum / Disruptor, Zykliker, Turnaround, Dividende / Einkommen, ETF / Basisinvestment, Spekulation und Krypto. Jede bringt Leitfragen, typische Kill-Kriterien, Kennzahlen für das Review nach den Quartalszahlen, einen Anlagehorizont und ein Überprüfungsintervall mit. Depotwatch schlägt die passende Vorlage nach Art und Risikoklasse der Position vor (★).

Journal-Vorlagen: Kauf, Nachkauf / Tranche, Verkauf, Quartalszahlen-Review (mit Erwartung, Überraschung und Kursreaktion) und Halten trotz Rücksetzer.
