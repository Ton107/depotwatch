#!/usr/bin/env node
'use strict';
/**
 * Writes docs/fundamental-regeln.md from the rules in the code, so the document can never say
 * something else than the app: `npm run docs`. A test compares both.
 */
const fs = require('node:fs');
const path = require('node:path');
const Q = require('../src/core/quality');
const V = require('../src/core/valuation');

const n = (v) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: 1 }).replace('-', '−');
const FILE = path.join(__dirname, '..', 'docs', 'fundamental-regeln.md');

function text() {
  const rules = Q.SECTIONS.map(([id, label]) => {
    const list = Q.RULES.filter((r) => r.section === id);
    return `### ${label}\n\n| Regel | Warum sie zählt | Schwellen |\n|---|---|---|\n${list.map((r) => `| **${r.label}**${r.only === 'financial' ? ' (nur Banken und Versicherer)' : r.skip === 'financial' ? '¹' : ''} | ${r.why} | ${Q.limitText(r.limits)} |`).join('\n')}`;
  }).join('\n\n');
  const criteria = Q.DEFAULT_CRITERIA.map((c) => `- ${Q.FIGURES[c.figure].label}: ${c.op === '>=' ? 'mindestens' : 'höchstens'} ${n(c.value)}${Q.FIGURES[c.figure].unit === '%' ? ' %' : Q.FIGURES[c.figure].unit === 'rank' ? ' von 100' : ''}`).join('\n');
  return `# Fundamental-Check, Bewertung und Szenarien

<!-- Diese Datei schreibt \`npm run docs\` aus dem Code. Änderungen gehören nach src/core/quality.js oder scripts/rules-doc.js. -->

Depotwatch prüft Aktien nach festen Regeln mit festen Schwellen. Kein Teil davon ist das Urteil einer KI. Ein Klick auf eine Zeile im Fundamental-Check zeigt jede Regel mit deinem Wert, dem Grund und der Schwelle. Das Ergebnis ordnet ein, es ist keine Empfehlung.

## Der Fundamental-Check

Jede Regel ergibt **gut**, **mittel**, **Achtung** oder **schwach**. Fehlen die Zahlen für eine Regel, zählt sie nicht mit, deshalb steht dort zum Beispiel „20 von 24 gut“ oder „7 von 12 gut“.

${rules}

¹ Gilt nicht für Banken und Versicherer: Umsatz, Schulden und Cashflow bedeuten dort etwas anderes. Für sie zählen Eigenkapitalrendite, Eigenkapitalquote, Kurs-Buchwert-Verhältnis und die Dividende im Verhältnis zum Gewinn.

**Der Bereich als Ganzes** ist schwach, wenn mindestens die Hälfte seiner Regeln schwach ist, steht auf Achtung, sobald eine Regel schwach ist oder mindestens die Hälfte auf Achtung steht, und ist gut, wenn mindestens die Hälfte gut ist.

## Deine Kriterien

Daneben prüft Depotwatch jede Aktie gegen deine eigene Liste. Der Vorschlag am Anfang sucht starke Unternehmen, die aus eigener Kraft wachsen und abverkauft sind:

${criteria}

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

Die Rechnung läuft rückwärts: Welches Wachstum des freien Cashflows über ${V.DCF.years} Jahre steckt im heutigen Unternehmenswert? Grundlage sind der Umsatz der letzten zwölf Monate mal die übliche Cashflow-Marge (Median der letzten fünf Jahre), ${n(V.DCF.rate)} % Renditeanspruch und danach ${n(V.DCF.terminal)} % ewiges Wachstum. Alle drei Annahmen kannst du ändern.

## Szenarien

Kurs in ${V.HORIZON} Jahren = Umsatz × Wachstum × Nettomarge ÷ Aktienzahl × KGV. Die Startwerte sind absichtlich nüchtern:

- **Wachstum:** die Schätzung der Analysten für die nächsten zwölf Monate gegen die letzten zwölf, danach nähert es sich dem bisherigen Wachstum an, höchstens 10 % im Jahr.
- **Marge:** zwischen der heutigen und der üblichen der letzten Jahre, nicht über den Schätzungen.
- **KGV:** Hohe übliche Werte rücken auf halbem Weg an 18 heran, etwa das langjährige Mittel des Marktes.
- **Bär und Bulle:** weniger und mehr Wachstum, dazu die schwachen und starken Werte aus der Geschichte.

Jede Zahl lässt sich ändern, auch die Gewichte (Start: 25, 50, 25 %). Dividenden sind nicht enthalten. Claude kann eigene Annahmen vorschlagen; den Kurs rechnet immer Depotwatch.

## Zahlenprüfung der Texte von Claude

Claude deutet, Depotwatch rechnet. Nach jeder Antwort vergleicht Depotwatch jede Zahl im Text mit den Zahlen, die Claude bekommen hat, mit Spielraum für Rundungen. Was sich nicht findet, ist unterstrichen. Das entdeckt erfundene und selbst gerechnete Zahlen. Es erkennt nicht, ob ein Satz inhaltlich stimmt oder ob eine richtige Zahl am falschen Platz steht.

## Messbare Kill-Kriterien

Kriterien mit Kennzahl, Richtung und Schwelle prüft Depotwatch nach neuen Zahlen selbst, im Depot und für beobachtete Aktien mit einer These. Beispiele: „Bruttomarge unter 60 %“, „Umsatzwachstum zwei Quartale in Folge unter 20 %“, „ROIC zwei Jahre in Folge unter 15 %“, „Nettoverschuldung über das 2,5-Fache des EBITDA“, „KGV über 50“, „Kurs unter 120 €“.

Die Regeln stehen in [\`quality.js\`](../src/core/quality.js), die Bewertung in [\`valuation.js\`](../src/core/valuation.js), die Zahlenprüfung in [\`verify.js\`](../src/core/verify.js).
`;
}

module.exports = { text, FILE };
if (require.main === module) { fs.writeFileSync(FILE, text()); console.log(`geschrieben: ${path.relative(process.cwd(), FILE)}`); }
