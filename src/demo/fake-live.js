'use strict';
/**
 * Demo and tests: a live stream with invented trades and answers "by Claude" that are put together
 * from the figures in the prompt. Nothing here talks to a server.
 */
const { toYahoo } = require('../services/eodhd');

/** A WebSocket with the messages of EODHD's streams. */
const FakeSocket = (priceOf) => class {
  constructor(url) {
    this.feed = new URL(url).pathname.split('/').pop();
    this.want = new Set();
    this.last = new Map();
    setTimeout(() => { this.onopen?.(); this.emit({ status_code: 200, message: 'Authorized' }); }, 5).unref?.();
    this.timer = setInterval(() => this.tick(), 700);
    this.timer.unref?.();
  }
  emit(m) { this.onmessage?.({ data: JSON.stringify(m) }); }
  send(text) { const m = JSON.parse(text); for (const s of m.symbols.split(',')) { if (m.action === 'subscribe') this.want.add(s); else this.want.delete(s); } }
  tick() {
    for (const s of this.want) {
      if (Math.random() < 0.35) continue;
      const y = this.feed === 'us' ? s : this.feed === 'eu' ? toYahoo(s.slice(0, s.lastIndexOf('.')), s.slice(s.lastIndexOf('.') + 1)) : this.feed === 'forex' ? `${s}=X` : s.replace('-USD', '-EUR');
      const ref = priceOf(y) * (this.feed === 'crypto' ? priceOf('EURUSD=X') : 1);
      const p = Math.max(ref * 0.985, Math.min(ref * 1.015, (this.last.get(s) || ref) * (1 + (Math.random() - 0.5) * 0.0012)));
      this.last.set(s, p);
      const t = Date.now();
      this.emit(this.feed === 'forex' ? { s, a: p * 1.0001, b: p * 0.9999, t } : this.feed === 'crypto' ? { s, p: String(p), q: '0.01', t } : { s, p: Math.round(p * 100) / 100, c: [], v: 10, dp: false, ms: 'open', t });
    }
  }
  close() { clearInterval(this.timer); this.onclose?.(); }
};

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** "Bruttomarge: 71,0 %" in the data sheet -> "71,0 %" */
const val = (prompt, label) => { const m = prompt.match(new RegExp(`- ${label.replace(/[()]/g, '\\$&')}: ([^\\n]+)`)); return m ? m[1].trim() : null; };

function company(prompt) {
  const v = (l) => val(prompt, l), name = prompt.match(/Analysiere (.+?) für einen Privatanleger/)?.[1] || 'das Unternehmen';
  const g = v('Umsatzwachstum (12 Monate)'), gm = v('Bruttomarge'), om = v('Operative Marge'), roic = v('Rendite auf das eingesetzte Kapital (ROIC)') || v('Eigenkapitalrendite'), pe = v('KGV'), f = v('KGV auf erwartete Gewinne'), imp = v('Eingepreistes Wachstum (10 Jahre)'), fcf = v('Freier Cashflow (12 Monate)'), fy = v('Cashflow-Rendite'), five = v('Umsatzwachstum je Jahr (bis 5 Jahre)');
  const thesis = /# Sicht des Anlegers/.test(prompt), before = /# Deine letzte Analyse/.test(prompt);
  return {
    kurzfazit: `${name} verdient sehr gut: Von 1 € Umsatz bleiben operativ ${om}, und das eingesetzte Kapital bringt ${roic} im Jahr. Der springende Punkt ist die Dauer dieses Wachstums, zuletzt ${g}. Offen ist, wie viel davon an wenigen Großkunden hängt, die ihre Budgets jederzeit kürzen können. (Beispieltext der Demo, nicht von Claude.)`,
    geschaeft: { urteil: 'stark', text: `Der Umsatz wuchs in fünf Jahren um ${five} im Jahr und in den letzten zwölf Monaten um ${g}. ${gm ? `Die Bruttomarge von ${gm} spricht für Preismacht.` : ''} ${fcf ? `Aus dem Geschäft kamen ${fcf} freier Cashflow.` : ''}` },
    bewertung: { urteil: 'teuer', text: `Das KGV liegt bei ${pe}, auf die erwarteten Gewinne gerechnet bei ${f}. ${imp ? `Der Kurs verlangt zehn Jahre lang ${imp} Wachstum im freien Cashflow.` : ''} Das lässt wenig Platz für ein schwaches Jahr.` },
    treiber: [{ titel: 'Nachfrage der Großkunden', text: `Der größte Teil des Wachstums von ${g} stammt aus wenigen, sehr großen Aufträgen.` }, { titel: 'Preis und Produktmix', text: gm ? `Teurere Produkte halten die Bruttomarge bei ${gm}.` : 'Höhere Prämien tragen das Ergebnis.' }, { titel: 'Skaleneffekt', text: `Die Kosten wachsen langsamer als der Umsatz, deshalb steigt die operative Marge auf ${om}.` }],
    staerken: [{ punkt: 'Hohe Kapitalrendite', beleg: `${roic} auf das eingesetzte Kapital.` }, { punkt: 'Gewinne kommen als Geld an', beleg: fcf ? `${fcf} freier Cashflow in zwölf Monaten.` : 'Die Ausschüttung ist durch den Gewinn gedeckt.' }, { punkt: 'Wachstum aus eigener Kraft', beleg: 'Der Firmenwert in der Bilanz ist kaum gestiegen.' }],
    schwaechen: [{ punkt: 'Hohe Erwartungen im Kurs', beleg: `KGV ${pe}${imp ? ` und ${imp} eingepreistes Wachstum` : ''}.` }, { punkt: 'Abhängigkeit von wenigen Kunden', beleg: 'Laut einem Artikel vom Branchentag stützen Großkunden den Ausblick.' }, { punkt: 'Druck auf die Preise', beleg: 'Ein Wettbewerber hat die Preise gesenkt. Bei einer um 5,5 Punkte niedrigeren Marge fiele der Gewinn spürbar.' }],
    gewinnqualitaet: `Die Gewinne sind durch Geld gedeckt. ${fy ? `Der freie Cashflow entspricht ${fy} des Börsenwerts.` : ''} Die Aktienvergütung ist klein im Verhältnis zum Umsatz.`,
    bilanz: 'Die Bilanz ist kein Engpass. Kasse und kurzfristige Anlagen decken die kurzfristigen Schulden.',
    eingepreist: imp ? `Der Markt rechnet mit ${imp} Cashflow-Wachstum über zehn Jahre. In den letzten fünf Jahren wuchs der Umsatz um ${five} im Jahr. Ob das Tempo hält, entscheidet über den Kurs.` : `Der Markt zahlt das ${f}-Fache der erwarteten Gewinne.`,
    nachrichten: [{ text: 'Ein Wettbewerber senkt die Preise. Das ist die wichtigste Meldung, weil sie die Marge direkt trifft.', datum: '' }, { text: 'Das Management bestätigt den Ausblick und verweist auf Großkunden.', datum: '' }],
    szenarien: { baer: { wachstum: 6, marge: 22, kgv: 16, aktien: 0, text: 'Großkunden pausieren, der Preisdruck steigt, der Markt zahlt nur noch einen durchschnittlichen Aufschlag.' }, basis: { wachstum: 14, marge: 32, kgv: 24, aktien: -0.5, text: 'Das Wachstum normalisiert sich, die Marge gibt leicht nach.' }, bulle: { wachstum: 22, marge: 40, kgv: 30, aktien: -1, text: 'Neue Anwendungen tragen das Wachstum weiter, die Preismacht bleibt.' } },
    these: thesis ? [{ punkt: 'Bruttomarge', status: 'bestätigt', text: gm ? `Mit ${gm} liegt sie klar über deiner Schwelle.` : 'Keine Angabe in den Daten.' }, { punkt: 'Großkunden wechseln zu eigenen Chips', status: 'offen', text: 'Dazu gibt es in den Daten keinen Beleg.' }] : [],
    kill: ['Bruttomarge unter 60 %', 'Umsatzwachstum unter 10 %', 'Freie Cashflow-Marge unter 20 %'],
    beobachten: [{ was: 'Bruttomarge im nächsten Bericht', wann: 'nächste Quartalszahlen' }, { was: 'Investitionspläne der größten Kunden', wann: 'laufend' }],
    gegenthese: `Du kaufst ein Unternehmen auf dem Höhepunkt eines Investitionszyklus. Jeder Kunde, der heute ${name} überrennt, arbeitet daran, morgen weniger zu brauchen. Fällt das Wachstum auf ein normales Maß, fallen Gewinn und Bewertung gleichzeitig.`,
    fragen: ['Was wäre für dich ein schlechtes Quartal, und was würdest du dann tun?', 'Würdest du die Aktie kaufen, wenn das Wachstum nur halb so hoch wäre?'],
    luecken: ['Umsatz je Großkunde ist nicht bekannt.', 'Zum Auftragsbestand gibt es keine Zahl.'],
    veraenderung: before ? 'Seit der letzten Analyse sind Bewertung und Zahlen fast unverändert. Neu ist die Meldung zum Preisdruck.' : '',
    sicherheit: { stufe: 'mittel', grund: 'Die Zahlen reichen weit zurück, aber die wichtigste Größe, der Anteil der Großkunden, fehlt.' },
  };
}

function reply(prompt, schema) {
  const v = (l) => val(prompt, l);
  const keys = Object.keys(schema?.properties || {});
  if (keys.includes('gegenthese')) return company(prompt);
  if (keys.includes('zeilen')) { const names = [...prompt.matchAll(/^# (.+)$/gm)].map((m) => m[1]).filter((n) => n !== 'Aufgabe'); return { kurzfazit: `${names[0]} wächst schneller, ${names[1]} ist breiter aufgestellt. Beide verdienen ihr Kapital. Den Preis dafür zahlst du bei ${names[0]}. (Beispieltext der Demo.)`, zeilen: [['Wachstum', 0], ['Margen', 0], ['Cashflow', 1], ['Bilanz', 1], ['Bewertung', 1]].map(([thema, i]) => ({ thema, text: `Hier liegt ${names[i]} vorn.`, vorn: names[i] })), profile: names.map((name) => ({ name, passt: 'Für Anleger mit mehreren Jahren Zeit.', risiko: 'Das Wachstum hängt an wenigen Kunden.' })), fragen: ['Welches Risiko trägst du schon im Depot?', 'Bei welchem Unternehmen verstehst du das Geschäft besser?'] }; }
  if (keys.includes('klumpen')) return { kurzfazit: 'Dein Depot wettet im Kern auf große US-Technologiewerte. Der Weltfonds verstärkt das, weil dieselben Unternehmen dort ganz oben stehen. Versicherer und Medizintechnik bringen Ruhe hinein. (Beispieltext der Demo.)', klumpen: [{ titel: 'Künstliche Intelligenz', text: 'Mehrere Positionen hängen an denselben Investitionsbudgets.' }, { titel: 'US-Dollar', text: 'Ein großer Teil der Gewinne fällt in Dollar an.' }], positionen: [...prompt.matchAll(/^## (.+?) \(([^)]+) des Depots\)$/gm)].slice(0, 8).map((m, i) => ({ name: m[1], ampel: i === 1 ? 'prüfen' : 'ruhig', grund: i === 1 ? `Mit ${m[2]} die größte Einzelwette, die Bewertung ist hoch.` : 'Keine Auffälligkeit in den Daten.' })), widersprueche: ['Deine Grenze pro Einzelwert und das Gewicht der größten Aktie passen nicht zusammen.'], umfeld: 'Sinkende Leitzinsen stützen Wachstumswerte, der Realzins bleibt aber hoch.', naechste: ['Thesen für Positionen ohne These schreiben', 'Größte Position gegen die eigene Grenze prüfen', 'Überschneidung mit dem Weltfonds ansehen'], luecken: ['Für die Kryptowährung gibt es keine Geschäftszahlen.'] };
  if (keys.includes('regime')) return { regime: 'Fallende Leitzinsen, steilere Kurve', kurzfazit: 'Die Notenbanken senken, aber lange Renditen folgen kaum. Der Knackpunkt ist, ob die Inflation das zulässt. (Beispieltext der Demo.)', treiber: [{ titel: 'Leitzins', text: 'Niedrigere kurze Zinsen entlasten Unternehmen mit variablen Krediten.' }, { titel: 'Realzins', text: 'Ein hoher Realzins bremst Gold und teure Wachstumswerte.' }], szenarien: [{ name: 'Weiche Landung', wahrscheinlich: 'eher wahrscheinlich', ausloeser: 'Inflation fällt weiter', folgen: 'Aktien und Anleihen steigen, der Dollar gibt nach.' }, { name: 'Neue Inflationswelle', wahrscheinlich: 'möglich', ausloeser: 'Ölpreis oder Zölle', folgen: 'Lange Renditen steigen, Wachstumswerte fallen, Gold schwankt.' }, { name: 'Abschwung', wahrscheinlich: 'unwahrscheinlich', ausloeser: 'Arbeitsmarkt kippt', folgen: 'Anleihen steigen, Aktien fallen, Gold hält sich.' }], depot: 'Dein Depot profitiert von fallenden Renditen und leidet unter einem schwachen Dollar.', beobachten: [{ was: 'US-Inflation', wann: 'Mitte des Monats' }, { was: 'Fed-Sitzung', wann: 'Ende des Monats' }], luecken: ['Positionierung der Anleger fehlt.'] };
  if (keys.includes('titel')) return { titel: 'Zahlen gut, Preis hoch', text: `Ich habe mir die Zahlen angesehen. Der Umsatz ist in zwölf Monaten um ${v('Umsatzwachstum (12 Monate)')} gewachsen, die operative Marge liegt bei ${v('Operative Marge')}.\n\nDas KGV von ${v('KGV')} lässt wenig Spielraum. Für meine These heißt das: Das Geschäft trägt, der Preis muss sich noch verdienen.\n\nIch schaue im nächsten Bericht zuerst auf die Marge. (Beispieltext der Demo.)`, frage: 'Bei welchem Kurs oder welcher Zahl würdest du deine Meinung ändern?' };
  return null;
}

async function stream({ prompt, schema, onProgress, signal, model }) {
  const fast = process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT;
  const wait = async (ms) => { if (!fast) await pause(ms); if (signal?.aborted) throw Object.assign(new Error('Abgebrochen'), { cancelled: true }); };
  for (let i = 0; i < 6; i++) { onProgress?.({ phase: 'denkt', chars: 0, text: '' }); await wait(500); }
  const json = schema ? reply(prompt, schema) : null;
  const text = json ? JSON.stringify(json) : `Kurz gesagt: Ja, solange das Wachstum trägt. Der Umsatz stieg in zwölf Monaten um ${val(prompt, 'Umsatzwachstum (12 Monate)')}, und das KGV liegt bei ${val(prompt, 'KGV')}.\n\nKritisch wird es, wenn beides gleichzeitig nachgibt. Dann fällt der Gewinn, und der Markt zahlt weniger für jeden Euro davon. (Beispieltext der Demo.)`;
  for (let i = 0; i < 8; i++) { const part = text.slice(0, Math.ceil((text.length * (i + 1)) / 8)); onProgress?.({ phase: 'schreibt', chars: part.length, text: part }); await wait(260); }
  const usage = { input_tokens: Math.round(prompt.length / 3.2), output_tokens: 6200 };
  return { text, json, usage, cost: (usage.input_tokens * 4 + usage.output_tokens * 20) / 1e6, model: model || 'claude-opus-5-6', stop: 'end_turn' };
}

module.exports = { FakeSocket, stream };
