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
 * Key days of the whole depot.
 * @param {object} p
 * @param {Array<{day:string, value:number, flow?:number, twr:number}>} p.points  daily history
 * @param {Array} p.transactions   trades (for the holdings on each day)
 * @param {Object<string, Array<[string, number]>>} p.prices  daily prices in the base currency per key
 * @param {Array<[string, number]>} [p.benchmark]
 * @param {Object<string,string>} [p.names]
 * @param {string} [p.from]  first day of the range
 * @param {number} [p.max]   how many events at most
 */
function depotKeyEvents({ points, transactions, prices, benchmark, names = {}, from = '0000-01-01', max = 6 }) {
  // the move of each day comes only from price changes of what was held the day before, so own
  // trades at prices away from the close (and their fees) never look like an event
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
    // a single position with a shock (an earnings crash, say) can matter without the whole depot moving much
    const shock = bigDay ? null : d.contrib.find((c) => Math.abs(c.ret) >= 0.08 && Math.abs(c.gain) >= 0.006 * d.prevValue);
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

/** Number of events that fit a chart range. */
const MAX_EVENTS = { '1M': 3, '3M': 4, YTD: 6, '1Y': 6, '3Y': 8, MAX: 8 };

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

/** Most telling macro events of a day: rate decisions and inflation first. */
const MACRO_PRIORITY = [
  /zins|interest rate|rate decision|fomc|federal funds|ezb|ecb|boj/i,
  /inflation|cpi|verbraucherpreis|pce|ppi/i,
  /non.?farm|arbeitsmarkt|payroll|unemployment|arbeitslos/i,
  /gdp|bip|wachstum/i,
  /pmi|ifo|ism|einkaufsmanager/i,
];
/** High-importance calendar entries (importance 3, see calendar.fromTradingView), most telling first. */
function macroPriority(e) {
  const t = `${e.title || ''} ${e.orig || ''}`;
  const i = MACRO_PRIORITY.findIndex((r) => r.test(t));
  return i < 0 ? 9 : i;
}
function rankMacro(list) {
  return list.filter((e) => (e.importance ?? 0) >= 3).sort((a, b) => macroPriority(a) - macroPriority(b));
}

module.exports = { depotKeyEvents, securityKeyEvents, tradeMarkers, rankMacro, macroPriority, robustSigma, priceAt, MAX_EVENTS, addDays };
