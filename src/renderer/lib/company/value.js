import { h, fill } from '../dom.js';
import { card, seg, attempt, toast } from '../ui.js';
import { isNum } from '../format.js';
import { percent, plain, cash, sym } from '../figures.js';
import { band, ranges, fan } from '../finviz.js';

const x1 = (v, whole) => plain(v, whole ? 0 : 1);
const METRICS = { pe: ['KGV', x1], evs: ['EV/Umsatz', x1], evebitda: ['EV/EBITDA', x1], pb: ['KBV', x1], fcfy: ['Cashflow-Rendite', (v, whole) => percent(v, whole ? 0 : 1)] };
const EXPLAIN = {
  pe: 'Kurs geteilt durch den Gewinn je Aktie der letzten zwölf Monate.', evs: 'Börsenwert plus Nettoschulden, geteilt durch den Umsatz. Hilft, wenn die Gewinne schwanken.',
  evebitda: 'Börsenwert plus Nettoschulden, geteilt durch das Ergebnis vor Zinsen, Steuern und Abschreibungen.', pb: 'Kurs geteilt durch das Eigenkapital je Aktie. Wichtig bei Banken und Versicherern.',
  fcfy: 'Freier Cashflow im Verhältnis zum Börsenwert. Hier gilt: je höher, desto günstiger.',
};

export function valuePart(v) {
  const d = v.data;
  if (!d.v) return card('Bewertung', null, h('p', { class: 'mute' }, 'Ohne aktuellen Kurs lässt sich die Aktie gerade nicht bewerten.'), h('p', { class: 'small' }, (d.notes || []).map((n) => n.text).join(' ')));
  return [historyCard(v), h('div', { class: 'co-two even' }, rangesCard(v), dcfCard(v)), scenarioCard(v)];
}

function historyCard(v) {
  const d = v.data, H = d.v.hist || {}, have = Object.keys(METRICS).filter((k) => H[k]);
  if (!have.length) return card('Gegen die eigene Geschichte', null, h('p', { class: 'mute' }, 'Für einen Vergleich reichen Kurse und Zahlen noch nicht zurück.'));
  const m = have.includes(v.metric) ? v.metric : have.includes(d.v.lead) ? d.v.lead : have[0], x = H[m], f = METRICS[m][1];
  const cheap = m === 'fcfy' ? x.now >= x.median : x.now <= x.median;
  return card('Gegen die eigene Geschichte', seg(have.map((k) => [k, METRICS[k][0]]), m, (k) => { v.metric = k; v.paint(); }, 'Kennzahl'),
    h('p', null, h('b', null, `${METRICS[m][0]} ${f(x.now)}`), `, üblich waren ${f(x.q25)} bis ${f(x.q75)}, in der Mitte ${f(x.median)}. `,
      h('span', { class: 'tag ' + (x.rank <= 35 ? 'good' : x.rank >= 70 ? 'warn' : '') }, x.rank <= 35 ? 'günstiger als üblich' : x.rank >= 70 ? 'teurer als üblich' : cheap ? 'im üblichen Bereich, eher günstig' : 'im üblichen Bereich, eher teuer')),
    band({ points: d.v.points.map((p) => [p.day, p[m]]), q25: x.q25, median: x.median, q75: x.q75, fmt: f, name: METRICS[m][0], height: 240, label: `${METRICS[m][0]} der letzten Jahre` }),
    h('p', { class: 'mute small' }, `${EXPLAIN[m]} Das graue Band ist die mittlere Hälfte aller Monate (${Math.round(x.n / 12)} Jahre). Jeder Monat rechnet nur mit Zahlen, die damals schon veröffentlicht waren.`));
}

function rangesCard(v) {
  const d = v.data, q = d.quote.currency;
  if (!d.ranges?.length) return null;
  return card('Preisspannen aus mehreren Blickwinkeln', null,
    ranges({ rows: d.ranges, price: d.v.price, fmt: (x, axis) => (axis ? plain(x, 0) : cash(x, q, Math.abs(x) >= 200 ? 0 : 2)), label: 'Preisspannen' }),
    h('p', { class: 'mute small' }, 'Der senkrechte Strich in jedem Balken ist die Mitte. Keine Spanne ist ein Kursziel: Interessant ist, wo sich mehrere überschneiden und wo der Kurs dazu steht.'));
}

/** Number field that saves a moment after the last key. */
function field(label, value, unit, onSet, { step = 0.5, hint } = {}) {
  let t;
  return h('label', { class: 'nf', title: hint || '' }, h('span', null, label), h('span', { class: 'nf-in' }, h('input', { type: 'number', step, value: isNum(value) ? Math.round(value * 10) / 10 : '', oninput: (e) => { clearTimeout(t); const x = e.target.value; t = setTimeout(() => onSet(x === '' ? null : Number(x)), 450); } }), h('i', null, unit)));
}

function dcfCard(v) {
  const r = v.data.dcf, d = v.data, q = d.quote.currency;
  if (!r) return card('Was der Kurs voraussetzt', null, h('p', { class: 'mute' }, d.financial ? 'Bei Banken und Versicherern ergibt ein Cashflow-Modell keinen Sinn. Schau auf KBV und Eigenkapitalrendite.' : 'Dafür fehlt ein belastbarer freier Cashflow.'));
  const out = h('div'), e = d.v.expected || {};
  const results = () => {
    const x = v.data.dcf;
    if (!x) { fill(out, h('p', { class: 'mute' }, 'Mit diesen Annahmen lässt sich nichts ausrechnen.')); return; }
    const max = Math.max(d.v.price, ...x.table.map((t) => t.price));
    fill(out,
      h('p', { class: 'dcf-big' }, h('b', { class: 'num' }, isNum(x.growth) ? percent(x.growth) : x.above ? `über ${x.above} %` : 'unter 0 %'), h('span', null, ' Wachstum des freien Cashflows im Jahr, zehn Jahre lang, stecken im Kurs.')),
      h('p', { class: 'small' }, [e.past ? `Umsatz der letzten ${e.past.years} Jahre: ${percent(e.past.value, 1, true)} im Jahr. ` : '', isNum(e.next2) ? `Analysten für die nächsten zwei Jahre: ${percent(e.next2, 1, true)}.` : '']),
      h('div', { class: 'dcf-t', role: 'table', 'aria-label': 'Wachstum und fairer Kurs' }, x.table.map((t) => h('div', { role: 'row', class: isNum(x.growth) && Math.abs(t.growth - x.growth) <= 2.5 ? 'on' : '' }, h('span', { class: 'num' }, `${t.growth} %`), h('span', { class: 'b' }, h('i', { style: { width: `${(t.price / max) * 100}%` } })), h('b', { class: 'num' }, cash(t.price, q, t.price >= 200 ? 0 : 2))))),
      h('p', { class: 'mute small' }, `Links das Wachstum, rechts der Kurs, der dazu passen würde. Heute: ${cash(d.v.price, q)}.`));
  };
  const cur = { margin: r.margin, rate: r.rate, terminal: r.terminal };
  const save = async (k, x) => { cur[k] = x; const n = await attempt(() => v.ctx.api.companyAssume(v.id, { dcf: { ...(v.data.own?.dcf || {}), [k]: x } })); if (n) { v.set(n); results(); undo.hidden = false; } };
  results();
  const undo = h('button', { class: 'link small', type: 'button', hidden: !d.own?.dcf, onclick: async () => { const n = await attempt(() => v.ctx.api.companyAssume(v.id, { dcf: null })); if (n) { v.set(n); v.paint(); } } }, 'Zurücksetzen');
  return card('Was der Kurs voraussetzt', undo,
    out,
    h('div', { class: 'nfs' }, field('Cashflow-Marge', r.margin, '%', (x) => save('margin', x), { hint: `Vorschlag: ${r.marginFrom || 'Median der letzten Jahre'}` }), field('Renditeanspruch', r.rate, '%', (x) => save('rate', x), { hint: 'So viel soll die Anlage im Jahr bringen.' }), field('Ewiges Wachstum', r.terminal, '%', (x) => save('terminal', x), { hint: 'Wachstum nach dem zehnten Jahr' })));
}

const NAMES = { bear: ['Bär', 'Was ist, wenn es schlecht läuft?'], base: ['Basis', 'Was hältst du für wahrscheinlich?'], bull: ['Bulle', 'Was ist, wenn fast alles klappt?'] };
const INPUTS = [['growth', 'Umsatz im Jahr', '%', 0.5], ['margin', 'Nettomarge am Ende', '%', 0.5], ['pe', 'KGV am Ende', '', 0.5], ['shares', 'Aktienzahl im Jahr', '%', 0.1], ['weight', 'Gewicht', '%', 5]];

function scenarioCard(v) {
  const d = v.data, s = d.scen, q = d.quote.currency;
  if (!s) return card('Szenarien für fünf Jahre', null, h('p', { class: 'mute' }, 'Dafür fehlen Umsatz, Aktienzahl oder Kurs.'));
  const chart = h('div'), sum = h('p'), cells = {};
  const draft = { sc: Object.fromEntries(s.list.map((x) => [x.id, { growth: x.growth, margin: x.margin, pe: x.pe, shares: x.shares }])), w: Object.fromEntries(s.list.map((x) => [x.id, x.weight])) };
  const results = () => {
    const x = v.data.scen;
    if (!x) return;
    fill(chart, fan({ past: d.v.points.map((p) => [p.day, p.price]), price: d.v.price, list: x.list, years: x.years, fmt: (n, axis) => (axis ? plain(n, 0) : cash(n, q, n >= 200 ? 0 : 2)), height: 250, label: 'Szenarien' }));
    for (const l of x.list) fill(cells[l.id], h('div', null, h('b', { class: 'num' }, cash(l.price, q, l.price >= 200 ? 0 : 2)), h('span', { class: 'mute small' }, `Kurs in ${x.years} Jahren`)), h('div', null, h('b', { class: 'num ' + (l.perYear >= 0 ? 'up' : 'down') }, percent(l.perYear, 1, true)), h('span', { class: 'mute small' }, 'im Jahr')), h('div', null, h('b', { class: 'num' }, cash(l.today, q, l.today >= 200 ? 0 : 2)), h('span', { class: 'mute small' }, `heute wert bei ${plain(x.rate, 0)} % Anspruch`)));
    fill(sum, 'Mit deinen Gewichten ergibt sich ein mittlerer Kurs von ', h('b', { class: 'num' }, cash(x.expected, q, x.expected >= 200 ? 0 : 2)), ` in ${x.years} Jahren, das sind `, h('b', { class: 'num ' + (x.expectedPerYear >= 0 ? 'up' : 'down') }, percent(x.expectedPerYear, 1, true)), ' im Jahr', isNum(x.dividend) && x.dividend > 0.05 ? ` plus rund ${percent(x.dividend)} Dividende.` : ', ohne Dividenden.');
  };
  const save = async () => { const n = await attempt(() => v.ctx.api.companyAssume(v.id, { scenarios: draft.sc, weights: draft.w })); if (n) { v.set(n); results(); reset.hidden = false; } };
  const a = d.analyses?.[0]?.answer?.szenarien;
  const reset = h('button', { class: 'btn small', type: 'button', hidden: !d.own?.scenarios && !d.own?.weights, onclick: async () => { const n = await attempt(() => v.ctx.api.companyAssume(v.id, { scenarios: null, weights: null }), 'Wieder auf den Vorschlägen'); if (n) { v.set(n); v.paint(); } } }, 'Vorschläge');
  const grid = h('div', { class: 'scen' }, s.list.map((x) => {
    cells[x.id] = h('div', { class: 'scen-r' });
    return h('div', { class: 'scen-c ' + x.id }, h('h3', null, h('i', null), NAMES[x.id][0]), h('p', { class: 'mute small' }, NAMES[x.id][1]),
      INPUTS.map(([k, label, unit, step]) => field(label, k === 'weight' ? x.weight : x[k], unit, (n) => { if (k === 'weight') draft.w[x.id] = n ?? 0; else if (n !== null) draft.sc[x.id][k] = n; save(); }, { step })), cells[x.id]);
  }));
  results();
  return card('Szenarien für fünf Jahre', h('span', { class: 'actions' }, a ? h('button', { class: 'btn small', type: 'button', title: 'Übernimmt die Annahmen aus der letzten Analyse', onclick: async () => { const n = await attempt(() => v.ctx.api.companyAssume(v.id, { scenarios: a })); if (n) { v.set(n); v.paint(); toast('Szenarien von Claude übernommen'); } } }, 'Von Claude übernehmen') : null, reset),
    chart, sum, grid,
    h('p', { class: 'mute small' }, `Umsatz heute ${plain((d.ttm?.[0]?.revenue ?? d.years[0].revenue) / 1e9, 1)} Mrd. ${sym(d.currency)}. Jede Änderung rechnet sofort neu und wird gespeichert. Das Ergebnis ist nur so gut wie deine Annahmen.`));
}
