# Risikoklassen, Zielaufteilung und Entscheidungs-Check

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
