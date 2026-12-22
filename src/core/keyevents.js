'use strict';
/**
 * Key events for the charts: the few days that really moved the depot (or one security),
 * found from the data itself, with what drove them. Causes like earnings or macro data are
 * attached by the engine; this module only finds and measures the days.
 */
const { holdingsTimeline } = require('./ledger');

const DAY = 864e5;
const addDays = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekday = (k) => new Date(k + 'T00:00:00Z').getUTCDay();

/** Last price on or before a day in a [[day, price]] series (binary search). */
function priceAt(series, day) {
  if (!series || !series.length || series[0][0] > day) return undefined;
  let a = 0, b = series.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (series[m][0] <= day) a = m; else b = m - 1; }
  return series[a][1];
}

/** Robust daily volatility: 1.4826 × median absolute deviation, so the big days do not hide themselves. */
function robustSigma(rets) {
  const xs = rets.filter((r) => Number.isFinite(r) && r !== 0).sort((a, b) => a - b);
  if (xs.length < 10) return NaN;
  const med = xs[xs.length >> 1];
  const dev = xs.map((r) => Math.abs(r - med)).sort((a, b) => a - b);
  return 1.4826 * dev[dev.length >> 1];
}

/** Picks the highest scores with a minimum distance in days between them, then sorts by date. */
function pickSpread(cands, max, minGap) {
  const out = [];
  for (const c of cands.slice().sort((a, b) => b.score - a.score)) {
    if (out.length >= max) break;
    if (out.some((o) => Math.abs(Date.parse(o.day) - Date.parse(c.day)) < minGap * DAY)) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** Consecutive days around an event that moved the same way (a crash or rally over several days). */
function runAround(days, i, sigma) {
  const sign = Math.sign(days[i].ret);
  const strong = (d) => d && Math.sign(d.ret) === sign && Math.abs(d.ret) >= sigma;
  let a = i, b = i;
  const quiet = (d) => d && d.ret === 0 && weekday(d.day) % 6 === 0; // weekend without trading
  for (let j = i - 1, n = 0; j >= 0 && n < 4; j--) { if (quiet(days[j])) continue; if (!strong(days[j])) break; a = j; n++; }
  for (let j = i + 1, n = 0; j < days.length && n < 4; j++) { if (quiet(days[j])) continue; if (!strong(days[j])) break; b = j; n++; }
  if (a === b) return null;
  let f = 1, gain = 0;
  for (let j = a; j <= b; j++) { f *= 1 + days[j].ret; gain += days[j].gain; }
  return { from: days[a].day, to: days[b].day, ret: f - 1, gain, days: b - a + 1 };
}

/**
 * Daily moves of the depot that come only from price changes of what was held the day before, so
 * own trades at prices away from the close (and their fees) never look like an event.
 * @returns {Array<{day, prev, ret, gain, prevValue, value, contrib:Array<{key, name, ret, gain, weight}>}>}
 */
function dayMoves({ points, transactions, prices, names = {} }) {
  const steps = holdingsTimeline(transactions);
  let si = 0, held = {};
  const days = [];
  for (let i = 1; i < points.length; i++) {
    const p = points[i], q = points[i - 1];
    while (si < steps.length && steps[si].day < p.day) { held = steps[si].shares; si++; }
    if (!(q.value > 0)) continue;
    const contrib = [];
    let gain = 0;
    for (const [key, sh] of Object.entries(held)) {
      if (!(sh > 0)) continue;
      const p0 = priceAt(prices[key], q.day), p1 = priceAt(prices[key], p.day);
      if (!(p0 > 0) || !(p1 > 0)) continue;
      const g = sh * (p1 - p0);
      gain += g;
      if (g) contrib.push({ key, name: names[key] || key, ret: p1 / p0 - 1, gain: g, weight: (sh * p0) / q.value });
    }
    days.push({ day: p.day, prev: q.day, ret: gain / q.value, gain, prevValue: q.value, value: p.value, contrib });
  }
  return days;
}

/** What a period (after the close of `from` up to the close of `to`) did to the depot. */
function spanImpact(days, from, to) {
  let f = 1, gain = 0, n = 0;
  const by = {};
  for (const d of days) {
    if (d.day <= from || d.day > to) continue;
    f *= 1 + d.ret; gain += d.gain; n++;
    for (const c of d.contrib) {
      const x = (by[c.key] ||= { key: c.key, name: c.name, f: 1, gain: 0 });
      x.f *= 1 + c.ret; x.gain += c.gain;
    }
  }
  if (!n) return null;
  const contrib = Object.values(by).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)).slice(0, 4)
    .map((x) => ({ key: x.key, name: x.name, ret: x.f - 1, gain: x.gain, share: gain ? x.gain / gain : 0 }));
  return { ret: f - 1, gain, contrib };
}

/**
 * Key days of the whole depot.
 * @param {object} p
 * @param {Array<{day:string, value:number, flow?:number, twr:number}>} p.points  daily history
 * @param {Array} p.transactions   trades (for the holdings on each day)
 * @param {Object<string, Array<[string, number]>>} p.prices  daily prices in the base currency per key
 * @param {Array<[string, number]>} [p.benchmark]
 * @param {Object<string,string>} [p.names]
 * @param {string} [p.from]  first day of the range
 * @param {number} [p.max]   how many events at most
 * @param {Array} [p.days]   dayMoves() of the same input, if already known
 */
function depotKeyEvents({ points, transactions, prices, benchmark, names = {}, from = '0000-01-01', max = 6, days = dayMoves({ points, transactions, prices, names }) }) {
  const sigma = robustSigma(days.map((d) => d.ret));
  if (!Number.isFinite(sigma)) return { events: [], sigma };

  const inRange = days.filter((d) => d.day >= from);
  // small amounts in the first weeks should not outrank real moves of the grown depot
  const values = inRange.map((d) => d.prevValue).sort((a, b) => a - b);
  const typical = values.length ? values[values.length >> 1] : 0;
  const cands = [];
  for (const d of inRange) {
    d.contrib.sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain));
    const bigDay = Math.abs(d.ret) >= Math.max(2.5 * sigma, 0.015);
    // a single position with a shock (an earnings crash, say) counts even on a milder day of the depot
    const shock = bigDay || Math.abs(d.ret) < 0.01 ? null : d.contrib.find((c) => Math.abs(c.ret) >= 0.08 && Math.abs(c.gain) >= 0.006 * d.prevValue && Math.sign(c.gain) === Math.sign(d.ret));
    if (!bigDay && !shock) continue;
    const denom = Math.max(d.prevValue, 0.25 * typical);
    const score = Math.max(Math.abs(d.gain), shock ? Math.abs(shock.gain) : 0) / denom;
    cands.push({ ...d, shock: shock ? shock.key : null, score });
  }
  const span = inRange.length ? (Date.parse(inRange[inRange.length - 1].day) - Date.parse(inRange[0].day)) / DAY : 0;
  const picked = pickSpread(cands, max, Math.max(2, Math.round(span / 30)));
  const events = picked.map((c) => {
    const i = days.findIndex((d) => d.day === c.day);
    const b0 = priceAt(benchmark, c.prev), b1 = priceAt(benchmark, c.day);
    return {
      day: c.day, ret: c.ret, gain: c.gain, value: c.value, prevValue: c.prevValue,
      bench: b0 > 0 && b1 > 0 ? b1 / b0 - 1 : undefined,
      contrib: c.contrib.slice(0, 4).map((x) => ({ ...x, share: c.gain ? x.gain / c.gain : 0 })),
      shock: c.shock,
      run: runAround(days, i, sigma),
    };
  });
  return { events, sigma };
}

/**
 * Key days of one security: its biggest daily moves.
 * @param {Array<[string, number]>} series  daily prices (base or quote currency)
 */
function securityKeyEvents(series, { benchmark, from = '0000-01-01', max = 5, crypto = false } = {}) {
  const days = [];
  for (let i = 1; i < series.length; i++) {
    if (!crypto && weekday(series[i][0]) % 6 === 0) continue;
    days.push({ day: series[i][0], prev: series[i - 1][0], ret: series[i][1] / series[i - 1][1] - 1, price: series[i][1], prevPrice: series[i - 1][1], gain: 0 });
  }
  const sigma = robustSigma(days.map((d) => d.ret));
  if (!Number.isFinite(sigma)) return { events: [], sigma };
  const inRange = days.filter((d) => d.day >= from);
  const floor = crypto ? 0.08 : 0.04;
  const cands = inRange.filter((d) => Math.abs(d.ret) >= Math.max(3 * sigma, floor)).map((d) => ({ ...d, score: Math.abs(d.ret) }));
  const span = inRange.length ? (Date.parse(inRange[inRange.length - 1].day) - Date.parse(inRange[0].day)) / DAY : 0;
  const events = pickSpread(cands, max, Math.max(2, Math.round(span / 30))).map((c) => {
    const b0 = priceAt(benchmark, c.prev), b1 = priceAt(benchmark, c.day);
    const i = days.findIndex((d) => d.day === c.day);
    return { day: c.day, ret: c.ret, price: c.price, prevPrice: c.prevPrice, bench: b0 > 0 && b1 > 0 ? b1 / b0 - 1 : undefined, run: runAround(days, i, sigma) };
  });
  return { events, sigma };
}

/** Number of single days that fit a chart range next to the market phases. */
const MAX_EVENTS = { '1M': 2, '3M': 3, YTD: 3, '1Y': 4, '3Y': 4, MAX: 4 };

/**
 * Buy and sell markers per day: new positions and complete sales stand out, top-ups stay quiet.
 * @returns {Array<{day, kind:'new'|'buy'|'sell'|'exit'|'mixed', items:[{type, key, name, shares, amount, first, last}]}>}
 */
function tradeMarkers(transactions, names = {}, from = '0000-01-01') {
  const trades = transactions.filter((t) => t.type === 'BUY' || t.type === 'SELL').slice().sort((a, b) => a.date.localeCompare(b.date));
  const shares = {};
  const byDay = new Map();
  for (const t of trades) {
    const before = shares[t.key] || 0;
    shares[t.key] = Math.max(0, before + (t.type === 'BUY' ? t.shares : -t.shares));
    if (shares[t.key] < 1e-9) shares[t.key] = 0;
    const day = t.date.slice(0, 10);
    if (day < from) continue;
    const item = { type: t.type, key: t.key, name: names[t.key] || t.name || t.key, shares: t.shares, amount: t.amount, first: t.type === 'BUY' && before <= 1e-9, last: t.type === 'SELL' && shares[t.key] === 0 };
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(item);
  }
  return [...byDay.entries()].map(([day, items]) => {
    const buys = items.some((x) => x.type === 'BUY'), sells = items.some((x) => x.type === 'SELL');
    const kind = buys && sells ? 'mixed' : sells ? (items.some((x) => x.last) ? 'exit' : 'sell') : items.some((x) => x.first) ? 'new' : 'buy';
    return { day, kind, items };
  });
}

/** "3,4%", "187K", "4.25 %" -> number; empty or unreadable -> undefined. */
function figure(s) {
  const m = String(s ?? '').replace(/\u2212/g, '-').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

const PLACE = { US: 'US', EU: 'Eurozone', JP: 'Japan' };
const BANK = { US: 'Fed', EU: 'EZB', JP: 'Bank of Japan' };
const de = (v, unit = ' %') => v.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + unit;

/**
 * Whether a release can explain a big market day: a rate decision that changed the rate, or US and
 * euro area data far from the forecast that points the same way as the market. Everything
 * published as expected, and data of smaller markets, explains nothing.
 * @param {object} e  calendar entry { orig, title, region, importance, actual, forecast, previous }
 * @param {number} move  market move of the day (0.02 = +2 %)
 */
function macroCause(e, move) {
  if ((e.importance ?? 0) < 3 || !PLACE[e.region]) return null;
  const t = `${e.orig || ''} ${e.title || ''}`;
  const a = figure(e.actual), f = figure(e.forecast), p = figure(e.previous);
  if (a === undefined) return null;
  const up = move > 0;
  if (/interest rate decision|rate decision|zinsentscheid|deposit facility/i.test(t)) {
    // no change explains nothing, and neither does a move against it (a hike on a day that rose)
    if (p === undefined || Math.abs(a - p) < 0.05 || (a < p) !== up) return null;
    const surprise = f !== undefined && Math.abs(a - f) >= 0.05;
    return { rank: 3, title: `${BANK[e.region]} ${a > p ? 'erhöht' : 'senkt'} den Leitzins`, detail: `${de(p)} auf ${de(a)}${surprise ? ', überraschend' : ''}` };
  }
  if (e.region === 'JP' || f === undefined) return null;
  const diff = a - f;
  const place = PLACE[e.region];
  const data = (rank, what, unit) => ({ rank, title: `${what} ${diff > 0 ? 'höher' : 'niedriger'} als erwartet`, detail: `${de(a, unit)} statt ${de(f, unit)}` });
  // higher inflation than expected weighs on the market, lower helps
  if (/inflation|\bcpi\b|\bpce\b|\bppi\b|verbraucherpreis|erzeugerpreis/i.test(t)) return Math.abs(diff) >= 0.095 && (diff < 0) === up ? data(2, `${place === 'US' ? 'US-Inflation' : 'Inflation der Eurozone'}`, ' %') : null;
  if (e.region !== 'US') return null;
  if (/non ?-?farm|payroll/i.test(t)) { const k = Math.abs(a) >= 10000 ? 1000 : 1; return Math.abs(diff) / k >= 50 ? { rank: 2, title: `US-Arbeitsmarkt ${diff > 0 ? 'stärker' : 'schwächer'} als erwartet`, detail: `${de(a / k, '.000')} neue Stellen statt ${de(f / k, '.000')}` } : null; }
  if (/unemployment rate|arbeitslosenquote/i.test(t)) return Math.abs(diff) >= 0.2 ? data(2, 'US-Arbeitslosenquote', ' %') : null;
  if (/\bgdp\b|\bbip/i.test(t)) return Math.abs(diff) >= 0.5 ? data(1, 'US-Wachstum', ' %') : null;
  return null;
}

/** The release of a day that best explains the move, or null. */
function bestMacroCause(list, move) {
  const order = { US: 0, EU: 1, JP: 2 };
  return (list || []).map((e) => ({ e, c: macroCause(e, move) })).filter((x) => x.c)
    .sort((a, b) => b.c.rank - a.c.rank || order[a.e.region] - order[b.e.region]).map((x) => ({ ...x.c, day: x.e.day }))[0] || null;
}

module.exports = { dayMoves, spanImpact, depotKeyEvents, securityKeyEvents, tradeMarkers, macroCause, bestMacroCause, robustSigma, priceAt, MAX_EVENTS, addDays };
