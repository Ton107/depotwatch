'use strict';
/**
 * Macro figures: tiles with change and place in the last years, yield curve now and earlier,
 * a plain description of the regime, and the same as text for Claude.
 */
const { fmtNum } = require('./company');

const ok = Number.isFinite;
const DAY = 864e5;
const NAMES = { bonds: 'Staatsanleihen weltweit', curve: 'US-Zinskurve', real: 'US-Realzinsen', fed: 'Leitzins der Fed', ecb: 'Einlagenzins der EZB', funding: 'Geldmarkt', credit: 'Kreditmarkt', vix: 'VIX', eurusd: 'Euro/Dollar', gold: 'Gold', oil: 'Öl (Brent)', tnx: 'US-Rendite 10 Jahre', tyx: 'US-Rendite 30 Jahre' };
const TENORS = ['1M', '3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '20Y', '30Y'];
const YEARS = { '1M': 1 / 12, '3M': 0.25, '6M': 0.5, '1Y': 1, '2Y': 2, '3Y': 3, '5Y': 5, '7Y': 7, '10Y': 10, '20Y': 20, '30Y': 30 };
const norm = (t) => String(t).toUpperCase().replace(/\s+/g, '').replace(/^(\d+)(MO|MONTHS?)$/, '$1M').replace(/^(\d+)(YR|YEARS?)$/, '$1Y');

/** Keeps every trading day of the last three months and one per week before that. */
function thin(curve) {
  const days = Object.keys(curve).sort(), cut = new Date(Date.now() - 100 * DAY).toISOString().slice(0, 10);
  const out = {};
  let last = 0;
  for (const d of days) {
    const t = Date.parse(d);
    if (d < cut && t - last < 6.5 * DAY) continue;
    last = t;
    out[d] = Object.fromEntries(Object.entries(curve[d]).map(([k, v]) => [norm(k), v]));
  }
  return out;
}

const seriesOf = (curve, tenor) => Object.entries(curve || {}).filter(([, x]) => ok(x[tenor])).map(([d, x]) => [d, x[tenor]]).sort((a, b) => a[0].localeCompare(b[0]));
/** Value on or before a day n days ago. */
function before(series, days) {
  const end = series[series.length - 1]?.[0];
  if (!end) return undefined;
  const want = new Date(Date.parse(end) - days * DAY).toISOString().slice(0, 10);
  for (let i = series.length - 1; i >= 0; i--) if (series[i][0] <= want) return series[i][1];
  return undefined;
}
/** Share of the time in which the value was lower than today; counts days, because older values are weekly. */
function placeOf(s, now) {
  let below = 0, all = 0;
  for (let i = 0; i < s.length - 1; i++) { const w = Math.min(10, (Date.parse(s[i + 1][0]) - Date.parse(s[i][0])) / DAY); all += w; if (s[i][1] < now) below += w; }
  return all > 0 ? Math.round((below / all) * 100) : undefined;
}
/** @param {'pp'|'%'|'pts'} kind  how a change is measured */
function tile(id, label, series, { unit = '%', dec = 2, kind = 'pp', hint = '' } = {}) {
  const s = (series || []).filter((x) => ok(x[1]));
  if (s.length < 2) return null;
  const now = s[s.length - 1][1];
  const diff = (o) => (ok(o) ? (kind === '%' ? (now / o - 1) * 100 : now - o) : undefined);
  const vals = s.map((x) => x[1]);
  const step = Math.max(1, Math.floor(s.length / 160));
  return {
    id, label, unit, dec, kind, hint, day: s[s.length - 1][0], now, month: diff(before(s, 30)), quarter: diff(before(s, 91)), year: diff(before(s, 365)),
    low: Math.min(...vals), high: Math.max(...vals), place: s.length > 60 ? placeOf(s, now) : undefined,
    points: s.filter((_, i) => i % step === 0 || i === s.length - 1),
  };
}

function build(p) {
  const tiles = [];
  const add = (...a) => { const t = tile(...a); if (t) tiles.push(t); };
  const y2 = seriesOf(p.curve, '2Y'), y10 = seriesOf(p.curve, '10Y'), y30 = seriesOf(p.curve, '30Y'), r10 = seriesOf(p.real, '10Y');
  const minus = (a, b) => { const m = new Map(b); return a.filter(([d]) => m.has(d)).map(([d, v]) => [d, Math.round((v - m.get(d)) * 1000) / 1000]); };
  add('y10', 'US-Rendite 10 Jahre', y10.length ? y10 : p.tnx, { hint: 'Der wichtigste Zins der Welt: Steigt er, sinkt der heutige Wert künftiger Gewinne.' });
  add('y30', 'US-Rendite 30 Jahre', y30.length ? y30 : p.tyx, { hint: 'Zeigt, wie viel Anleger für lange Laufzeiten und Staatsschulden verlangen.' });
  add('y2', 'US-Rendite 2 Jahre', y2, { hint: 'Spiegelt, was der Markt von der Notenbank erwartet.' });
  add('slope', 'Zinskurve (10 minus 2 Jahre)', minus(y10, y2), { unit: 'pp', hint: 'Negativ war die Kurve oft vor Rezessionen. Wird sie wieder steil, beginnt oft die heikle Phase.' });
  add('real10', 'US-Realzins 10 Jahre', r10, { hint: 'Zins nach Abzug der erwarteten Inflation. Hohe Realzinsen drücken Gold und teure Wachstumswerte.' });
  add('breakeven', 'Erwartete Inflation (10 Jahre)', minus(y10, r10), { hint: 'Differenz aus normaler und inflationsgeschützter Rendite.' });
  const fed = last(p.fed, /TARGET.*(UP|HIGH)|FFTR|DFEDTARU|FED/i), ecb = last(p.ecb, /DFR/i);
  if (fed) add('fed', 'Leitzins der Fed', fed, { hint: 'Obere Grenze des Zielbands.' });
  if (ecb) add('ecb', 'Einlagenzins der EZB', ecb, { hint: 'Zins, den Banken für Geld bei der EZB bekommen.' });
  add('vix', 'VIX (Schwankung S&P 500)', p.vix, { unit: '', dec: 1, kind: 'pts', hint: 'Unter 15 ruhig, über 25 nervös, über 35 Panik.' });
  add('eurusd', 'Euro in Dollar', p.eurusd, { unit: '$', dec: 4, kind: '%', hint: 'Steigt der Euro, sind deine Dollar-Werte in Euro weniger wert.' });
  add('gold', 'Gold (Unze)', p.gold, { unit: '$', dec: 0, kind: '%', hint: 'Läuft oft gegen Realzinsen und Dollar.' });
  add('oil', 'Öl (Brent)', p.oil, { unit: '$', dec: 1, kind: '%', hint: 'Treibt Inflation und Kosten.' });
  if (p.credit?.length) add('credit', 'Stress am Kreditmarkt (New York Fed)', p.credit.map((x) => [x.day, x.v]), { unit: '', dec: 2, kind: 'pts', hint: 'Steigt er, wird es für Unternehmen schwerer, sich Geld zu leihen.' });
  const es = (p.funding || []).filter((x) => /EFFR.?SOFR/i.test(x.code));
  if (es.length > 5) add('funding', 'Geldmarkt (EFFR minus SOFR)', es.map((x) => [x.day, x.bps]), { unit: 'bp', dec: 0, kind: 'pts', hint: 'Fällt der Wert deutlich ins Minus, ist kurzfristiges Geld knapp.' });
  const curve = p.curve && Object.keys(p.curve).length ? curveView(p.curve) : null;
  const world = bonds(p.bonds);
  return { tiles, curve, bonds: world, regime: [...regime(tiles), ...abroad(world)] };
}

const LANDS = { US: 'USA', DE: 'Deutschland', FR: 'Frankreich', IT: 'Italien', GB: 'Großbritannien', JP: 'Japan' };
/** Weekly values of the past and every day of the last three months: [[day, value]]. */
function thinSeries(series) {
  const cut = new Date(Date.now() - 100 * DAY).toISOString().slice(0, 10);
  let last = 0;
  return (series || []).filter(([d], i, a) => { const t = Date.parse(d); if (d < cut && t - last < 6.5 * DAY && i < a.length - 1) return false; last = t; return true; });
}
/** Government bonds by country: yields for 2, 10 and 30 years, change in three months, distance to Germany. */
function bonds(list) {
  const by = {};
  for (const b of list || []) if (b.s?.length > 1) (by[b.c] ||= {})[b.t] = b.s;
  const cell = (s) => { if (!s) return null; const [day, now] = s[s.length - 1], q = before(s, 91), y = before(s, 365); return { now, day, quarter: ok(q) ? now - q : undefined, year: ok(y) ? now - y : undefined }; };
  const rows = Object.entries(LANDS).filter(([c]) => by[c]).map(([c, name]) => ({ c, name, y2: cell(by[c]['2Y']), y10: cell(by[c]['10Y']), y30: cell(by[c]['30Y']), points: by[c]['10Y'] || [] }));
  const de = rows.find((r) => r.c === 'DE')?.y10?.now;
  for (const r of rows) if (r.c !== 'DE' && ok(de) && ok(r.y10?.now)) r.spread = r.y10.now - de;
  return rows.length ? rows : null;
}
/** Rules for bonds outside the US. */
function abroad(rows) {
  const by = Object.fromEntries((rows || []).map((r) => [r.c, r])), out = [], n = (v) => fmtNum(Math.abs(v), 2);
  const jp = by.JP, long = [jp?.y30, jp?.y10].find((x) => ok(x?.quarter) && Math.abs(x.quarter) >= 0.15);
  if (by.DE?.y10 && ok(by.DE.y10.quarter)) { const q = by.DE.y10.quarter; out.push({ tone: q > 0.25 ? 'warn' : q < -0.25 ? 'good' : 'neutral', text: `Zehnjährige Bundesanleihen bringen ${n(by.DE.y10.now)} %, ${Math.abs(q) < 0.1 ? 'fast so viel wie' : `${n(q)} Punkte ${q > 0 ? 'mehr' : 'weniger'} als`} vor drei Monaten.` }); }
  if (long) out.push({ tone: long.quarter > 0 ? 'warn' : 'neutral', text: `Japans Rendite für ${long === jp.y30 ? 30 : 10} Jahre ist in drei Monaten um ${n(long.quarter)} Punkte ${long.quarter > 0 ? 'gestiegen. Das macht Anleihen im Ausland für japanische Anleger weniger lohnend und kann Renditen weltweit nach oben ziehen' : 'gefallen'}.` });
  if (ok(by.IT?.spread)) { if (by.IT.spread >= 2) out.push({ tone: 'warn', text: `Italien zahlt ${n(by.IT.spread)} Punkte mehr als Deutschland: Anleger verlangen einen spürbaren Risikoaufschlag im Euroraum.` }); }
  return out;
}

/** The newest code of a group of policy rates that matches; the last one if none does. */
function last(rows, re) {
  if (!rows?.length) return null;
  const by = {};
  for (const r of rows) (by[r.code] ||= []).push([r.day, r.rate]);
  const codes = Object.keys(by), pick = codes.find((c) => re.test(c)) || codes.sort((a, b) => by[b].length - by[a].length)[0];
  return by[pick];
}

function curveView(curve) {
  const days = Object.keys(curve).sort();
  const pick = (n) => { const want = new Date(Date.parse(days[days.length - 1]) - n * DAY).toISOString().slice(0, 10); return [...days].reverse().find((d) => d <= want); };
  const row = (d, label) => (d ? { day: d, label, points: TENORS.filter((t) => ok(curve[d][t])).map((t) => ({ tenor: t, x: YEARS[t], y: curve[d][t] })) } : null);
  return [row(days[days.length - 1], 'heute'), row(pick(91), 'vor 3 Monaten'), row(pick(365), 'vor einem Jahr')].filter((r, i, a) => r && r.points.length > 4 && (i === 0 || r.day !== a[0].day));
}

/** Rules, not opinion: what the figures say in one line each. */
function regime(tiles) {
  const t = Object.fromEntries(tiles.map((x) => [x.id, x]));
  const out = [];
  const n = (v, d = 2) => fmtNum(v, d);
  if (t.fed && ok(t.fed.quarter)) out.push({ tone: t.fed.quarter < -0.05 ? 'good' : t.fed.quarter > 0.05 ? 'warn' : 'neutral', text: t.fed.quarter < -0.05 ? `Die Fed senkt: ${n(Math.abs(t.fed.quarter))} Punkte in drei Monaten auf ${n(t.fed.now)} %.` : t.fed.quarter > 0.05 ? `Die Fed erhöht: ${n(t.fed.quarter)} Punkte in drei Monaten auf ${n(t.fed.now)} %.` : `Die Fed hält ihren Leitzins bei ${n(t.fed.now)} %.` });
  if (t.y10 && ok(t.y10.quarter)) out.push({ tone: t.y10.quarter > 0.25 ? 'warn' : t.y10.quarter < -0.25 ? 'good' : 'neutral', text: `Die Rendite zehnjähriger US-Anleihen ${Math.abs(t.y10.quarter) < 0.1 ? 'ist in drei Monaten fast unverändert' : `ist in drei Monaten um ${n(Math.abs(t.y10.quarter))} Punkte ${t.y10.quarter > 0 ? 'gestiegen' : 'gefallen'}`} (${n(t.y10.now)} %).` });
  if (t.slope) out.push({ tone: t.slope.now < 0 ? 'warn' : 'neutral', text: t.slope.now < 0 ? `Die Zinskurve ist verkehrt herum: Zwei Jahre bringen mehr als zehn (${n(t.slope.now)} Punkte).` : `Die Zinskurve ist normal: Zehn Jahre bringen ${n(t.slope.now)} Punkte mehr als zwei${ok(t.slope.quarter) && t.slope.quarter > 0.25 ? ', und sie wird steiler' : ''}.` });
  if (t.real10) out.push({ tone: t.real10.now > 2 ? 'warn' : t.real10.now < 0.5 ? 'good' : 'neutral', text: `Der Realzins liegt bei ${n(t.real10.now)} %${t.real10.now > 2 ? ', das ist Gegenwind für Gold und teure Wachstumswerte' : t.real10.now < 0.5 ? ', das ist Rückenwind für Gold und Wachstumswerte' : ''}.` });
  if (t.vix) out.push({ tone: t.vix.now >= 25 ? 'warn' : 'neutral', text: `Der VIX steht bei ${n(t.vix.now, 1)}: ${t.vix.now >= 35 ? 'Panik' : t.vix.now >= 25 ? 'nervös' : t.vix.now >= 15 ? 'normale Schwankungen' : 'sehr ruhig'}.` });
  if (t.credit && ok(t.credit.place)) out.push({ tone: t.credit.place > 85 ? 'warn' : 'neutral', text: `Am Kreditmarkt ist der Stress ${t.credit.place > 85 ? 'höher als in' : t.credit.place < 40 ? 'niedriger als in' : 'ähnlich wie in'} den meisten Wochen der letzten Jahre.` });
  if (t.eurusd && ok(t.eurusd.quarter) && Math.abs(t.eurusd.quarter) >= 2) out.push({ tone: 'neutral', text: `Der Euro ist in drei Monaten um ${n(Math.abs(t.eurusd.quarter), 1)} % ${t.eurusd.quarter > 0 ? 'gestiegen, das drückt deine Dollar-Werte in Euro' : 'gefallen, das stützt deine Dollar-Werte in Euro'}.` });
  return out;
}

const show = (t) => `${fmtNum(t.now, t.dec)}${t.unit === '%' ? ' %' : t.unit === 'pp' ? ' Punkte' : t.unit ? ' ' + t.unit : ''}`;
const delta = (t, v) => (ok(v) ? `${v > 0 ? '+' : ''}${fmtNum(v, t.kind === '%' ? 1 : t.dec)}${t.kind === '%' ? ' %' : t.kind === 'pp' ? ' Punkte' : ''}` : 'unbekannt');

function sheet(m) {
  if (!m?.tiles?.length) return '';
  return [
    ...m.tiles.map((t) => `- ${t.label}: ${show(t)} (${t.day.split('-').reverse().join('.')}); ein Monat ${delta(t, t.month)}, drei Monate ${delta(t, t.quarter)}, ein Jahr ${delta(t, t.year)}${ok(t.place) ? `; höher als an ${t.place} % der Tage seit ${t.points[0][0].slice(0, 4)}` : ''}`),
    m.curve?.length ? `- US-Zinskurve: ${m.curve.map((c) => `${c.label} ${c.points.map((p) => `${p.tenor} ${fmtNum(p.y, 2)}`).join(', ')}`).join(' | ')}` : '',
    ...(m.bonds || []).map((b) => `- Staatsanleihen ${b.name}: ${[['2 Jahre', b.y2], ['10 Jahre', b.y10], ['30 Jahre', b.y30]].filter(([, x]) => x).map(([l, x]) => `${l} ${fmtNum(x.now, 2)} %${ok(x.quarter) ? ` (drei Monate ${x.quarter > 0 ? '+' : ''}${fmtNum(x.quarter, 2)} Punkte)` : ''}`).join(', ')}${ok(b.spread) ? `; zehn Jahre gegen Deutschland ${b.spread > 0 ? '+' : ''}${fmtNum(b.spread, 2)} Punkte` : ''}`),
    ...m.regime.map((r) => '- ' + r.text),
  ].filter(Boolean).join('\n');
}

/** Released figures that missed the estimate, newest first, as lines of text. */
function surprises(rows) {
  const num = (v) => fmtNum(v, Math.abs(v) >= 100 ? 0 : 1);
  return rows.filter((r) => ok(r.actual) && (ok(r.estimate) || ok(r.previous))).sort((a, b) => b.at - a.at)
    .filter((r) => /CPI|Inflation|PCE|PPI|GDP|Payroll|Unemployment|Jobless|PMI|ISM|Retail|Interest Rate|Industrial|Confidence|ZEW|Ifo|Durable|Housing/i.test(r.type))
    .map((r) => `- ${new Date(r.at).toISOString().slice(0, 10).split('-').reverse().join('.')} ${r.country} ${r.type}${r.comparison ? ` (${r.comparison})` : ''}: ${num(r.actual)}${ok(r.estimate) ? `, erwartet ${num(r.estimate)}` : ''}${ok(r.previous) ? `, zuvor ${num(r.previous)}` : ''}`);
}

module.exports = { NAMES, TENORS, YEARS, thin, thinSeries, bonds, tile, build, regime, sheet, surprises, seriesOf };
