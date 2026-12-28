'use strict';
/**
 * Building blocks for comparing the depot with single securities over any period:
 * when a security was held, prices seen from the start of a window, and the depot's value
 * and return over a few days from the real holdings of each moment.
 */
const EPS = 1e-9;
const TRADES = ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'];
const HALF_HOUR = 1800e3;

/** Periods in which shares were held: [{from, to}] as ISO dates, to = null while still held. */
function heldPeriods(txs) {
  const out = [];
  let shares = 0;
  for (const t of txs.filter((x) => TRADES.includes(x.type)).slice().sort((a, b) => a.date.localeCompare(b.date))) {
    const before = shares;
    shares = Math.max(0, shares + (t.type === 'BUY' || t.type === 'TRANSFER_IN' ? t.shares : -t.shares));
    if (shares < EPS) shares = 0;
    if (before === 0 && shares > 0) out.push({ from: t.date, to: null });
    else if (before > 0 && shares === 0 && out.length) out[out.length - 1].to = t.date;
  }
  return out;
}

/** Was it held at time t? Daily charts compare calendar days, intraday charts the exact time. */
function heldAt(periods, t, daily) {
  if (daily) {
    const day = new Date(t).toISOString().slice(0, 10);
    return periods.some((p) => p.from.slice(0, 10) <= day && (!p.to || day <= p.to.slice(0, 10)));
  }
  return periods.some((p) => Date.parse(p.from) <= t && (!p.to || t <= Date.parse(p.to)));
}

/** First and last moments of the periods inside a window, so short holdings stay visible. */
function edges(periods, from, to, daily) {
  const at = (iso) => (daily ? Date.parse(iso.slice(0, 10) + 'T12:00:00Z') : Date.parse(iso));
  return periods.flatMap((p) => [at(p.from), p.to ? at(p.to) : null]).filter((t) => t !== null && t > from && t < to);
}

/** Length of a candle: the most frequent distance between two of them. */
function stepOf(points) {
  const n = new Map();
  for (let i = 1; i < Math.min(points.length, 400); i++) { const d = points[i][0] - points[i - 1][0]; if (d > 0) n.set(d, (n.get(d) || 0) + 1); }
  return Math.min([...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || HALF_HOUR, HALF_HOUR);
}

/**
 * Prices of a window from short candles. A candle is stamped with its start; its price belongs to its end.
 * @param {{points:[number,number][], prevClose:number}} raw   prevClose = close before the first candle
 * @param {{price:number, time:number}} [live]                 newer quote
 * @returns {{base:number, times:number[], at:(t:number)=>number}}   at(): call with rising t
 */
function windowPrices(raw, live, start, now) {
  let base;
  const pts = [];
  const step = stepOf(raw?.points || []);
  for (const [t, v] of raw?.points || []) {
    const end = Math.min(t + step, now);
    if (end <= start) base = v; else pts.push([end, v]);
  }
  if (base === undefined) base = raw?.prevClose > 0 ? raw.prevClose : pts[0]?.[1] ?? live?.price;
  if (!(base > 0)) return null;
  if (live?.price > 0) {
    if (live.time >= start) { while (pts.length && pts[pts.length - 1][0] >= live.time) pts.pop(); pts.push([Math.min(live.time, now), live.price]); }
    else if (!pts.length) base = live.price;
  }
  return {
    base, times: pts.map((p) => p[0]),
    reader() { let k = 0, last = base; return (t) => { while (k < pts.length && pts[k][0] <= t) last = pts[k++][1]; return last; }; },
  };
}

/** Combines a price with its exchange rate: price in the base currency from the window start on. */
function inBase(price, div, rate) {
  return {
    base: price.base / div / (rate ? rate.base : 1), times: price.times,
    reader() { const p = price.reader(), r = rate ? rate.reader() : null; return (t) => p(t) / div / (r ? r(t) : 1); },
  };
}

/**
 * The depot over the window with the shares held at each moment.
 * v = value, n = money paid in since the start, r = time-weighted return in percent.
 * Securities without prices count at cost; shares moved in or out count at their price.
 * @param {{txs:object[], assets:Object<string, ReturnType<typeof inBase>>, times:number[], start:number}} p
 */
function depotWindow({ txs, assets, times, start }) {
  const trades = txs.filter((t) => TRADES.includes(t.type) && t.key).slice().sort((a, b) => a.date.localeCompare(b.date));
  const held = {}, cost = {};
  const read = Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, a.reader()]));
  const px = {};
  for (const [k, a] of Object.entries(assets)) px[k] = a.base;
  const apply = (t, live) => {
    const k = t.key;
    const have = held[k] || 0, c = cost[k] || 0;
    const market = px[k] !== undefined ? t.shares * px[k] : undefined;
    if (t.type === 'BUY' || t.type === 'TRANSFER_IN') {
      const paid = (t.amount + (t.fee || 0)) || t.shares * t.price;
      held[k] = have + t.shares; cost[k] = c + paid;
      return t.type === 'BUY' ? paid : live && market !== undefined ? market : paid;
    }
    const n = Math.min(t.shares, have);
    const out = have > EPS ? (c / have) * n : 0;
    held[k] = have - n; cost[k] = c - out;
    if (held[k] < EPS) { held[k] = 0; cost[k] = 0; }
    return -(t.type === 'SELL' ? t.amount - (t.fee || 0) : live && market !== undefined ? market : out);
  };
  let i = 0;
  while (i < trades.length && Date.parse(trades[i].date) <= start) apply(trades[i++], false);
  const value = () => Object.keys(held).reduce((s, k) => s + (held[k] > 0 ? (px[k] !== undefined ? held[k] * px[k] : cost[k]) : 0), 0);
  let prev = value();
  let n = 0, twr = 1;
  const points = [{ t: start, v: prev, n: 0, r: 0 }];
  for (const t of times) {
    if (t <= start) continue;
    for (const k of Object.keys(read)) px[k] = read[k](t);
    let flow = 0;
    while (i < trades.length && Date.parse(trades[i].date) <= t) flow += apply(trades[i++], true);
    const v = value();
    if (prev > EPS) { const f = (v - flow) / prev; if (Number.isFinite(f) && f > 0) twr *= f; }
    n += flow;
    points.push({ t, v, n, r: (twr - 1) * 100 });
    prev = v;
  }
  return points;
}

module.exports = { heldPeriods, heldAt, edges, windowPrices, inBase, depotWindow, TRADES };
