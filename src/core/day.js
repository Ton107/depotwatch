'use strict';
/**
 * "Today" runs from local midnight. The reference is the last price before midnight:
 *  - a share whose exchange has not opened yet has not moved today (yesterday's session does
 *    not count any more once the day is over),
 *  - anything that trades across midnight (crypto, currencies, Asian shares seen from the US)
 *    is measured from its price at midnight, not from the exchange's previous close.
 * The day chart, the "Heute" figures and the menu bar all use these functions.
 */
const { major, fxPair } = require('./fx');

const STEP = 60e3; // one minute

function startOfDay(now = Date.now()) { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); }
/** Next local midnight (23 or 25 hours later when the clocks change). */
function endOfDay(now = Date.now()) { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); }

/** Trades around the clock: currencies and crypto pairs. */
function is24h(symbol, type) {
  return /=X$/.test(symbol || '') || /-(EUR|USD|GBP|CHF|USDT|BTC)$/.test(symbol || '') || type === 'CRYPTOCURRENCY' || type === 'CURRENCY';
}

const timeOf = (q) => q.time || q.points?.[q.points.length - 1]?.[0] || q.fetched || 0;

/**
 * A quote seen from midnight.
 * @returns {{base:number, price:number, traded:boolean, at:(t:number)=>number}|null}
 *   base = price at midnight, at(t) = price at a time of today (call with rising t)
 */
function dayQuote(q, mid) {
  if (!q || !Number.isFinite(q.price)) return null;
  const pts = q.points || [];
  const time = timeOf(q);
  const traded = time >= mid;
  let base = q.price;
  let k = 0;
  if (traded) {
    let before;
    while (k < pts.length && pts[k][0] < mid) before = pts[k++][1];
    base = before ?? (q.prevClose > 0 ? q.prevClose : pts[k]?.[1] ?? q.price);
  }
  let last = base;
  return {
    base, price: q.price, traded,
    at(t) {
      if (!traded) return base;
      if (t >= time) return q.price;
      while (k < pts.length && pts[k][0] <= t) last = pts[k++][1];
      return last;
    },
  };
}

/** Change of a plain price since midnight in percent, or undefined. */
function dayPct(q, now = Date.now()) {
  const d = dayQuote(q, startOfDay(now));
  return d && d.base > 0 ? (d.price / d.base - 1) * 100 : undefined;
}

/**
 * Value of a position over the day in the base currency. Shares bought today count from their
 * purchase price: new money is not a gain, and the move before the purchase was not yours.
 * @param {object} pos    ledger position {shares, cost, lots: [{date, shares, costPerShare, moved}]}
 * @param {object} quote
 * @param {string} base   base currency
 * @param {(pair:string)=>object|undefined} fxQuote
 */
function dayPosition(pos, quote, base, fxQuote, mid) {
  const q = dayQuote(quote, mid);
  const pair = quote ? fxPair(base, quote.currency) : null;
  const fx = pair ? dayQuote(fxQuote(pair), mid) : null;
  if (!q || (pair && !(fx?.price > 0))) return { priced: false, start: pos.cost, end: pos.cost, at: () => pos.cost };
  const { div } = major(quote.currency);
  const conv = (v, r) => v / div / (pair ? r : 1);
  const fresh = (pos.lots || []).filter((l) => !l.moved && Date.parse(l.date) >= mid && l.costPerShare > 0)
    .map((l) => ({ t: Date.parse(l.date), shares: l.shares, cost: l.costPerShare }));
  const old = Math.max(0, pos.shares - fresh.reduce((a, l) => a + l.shares, 0));
  const value = (px, t) => old * px + fresh.reduce((a, l) => a + l.shares * (t < l.t ? l.cost : px), 0);
  const p0 = conv(q.base, fx?.base), p1 = conv(q.price, fx?.price);
  return {
    priced: true, traded: q.traded, price: p1, prev: p0,
    start: value(p0, mid - 1), end: value(p1, Infinity),
    at: (t) => value(conv(q.at(t), fx?.at(t)), t),
  };
}

/** Every minute from midnight to now. */
function dayTimes(now, mid) {
  const out = [];
  for (let t = mid; t < now; t += STEP) out.push(t);
  if (!out.length || now - out[out.length - 1] < 30e3 && out.length > 1) out.pop();
  out.push(now);
  return out.length > 1 ? out : [mid, Math.max(now, mid + 1)];
}

/** Chart of the day: the line runs from midnight to now, the axis to the next midnight. */
function dayChart(parts, now = Date.now()) {
  const mid = startOfDay(now);
  const times = dayTimes(now, mid);
  return {
    from: mid, to: endOfDay(now),
    baseline: parts.reduce((a, p) => a + p.start, 0),
    points: times.map((t, i) => ({ t, v: parts.reduce((a, p) => a + (i === times.length - 1 ? p.end : p.at(t)), 0) })),
  };
}

/**
 * When no exchange has opened today: the last trading day, so the figure is not lost on
 * weekends and before the opening. null as soon as something (other than crypto) trades.
 * @param {{value:number, quote:object, price:number, shares:number, symbol:string}[]} rows
 */
function lastSession(rows, mid) {
  const list = rows.filter((r) => r.quote && r.price > 0 && !is24h(r.symbol, r.quote.type));
  if (!list.length || list.some((r) => timeOf(r.quote) >= mid)) return null;
  const local = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const day = list.map((r) => local(timeOf(r.quote))).sort().pop();
  let abs = 0;
  for (const r of list) {
    const { price, prevClose } = r.quote;
    if (local(timeOf(r.quote)) === day && prevClose > 0) abs += r.shares * r.price * (1 - prevClose / price);
  }
  const total = rows.reduce((a, r) => a + r.value, 0);
  return { day, abs, pct: total - abs > 0 ? (abs / (total - abs)) * 100 : 0 };
}

/** Price before or after the regular US session, from the live stream. */
function extended(q) {
  const x = q?.ext;
  if (!x || !(x.price > 0) || !(q.price > 0) || Date.now() - x.time > 12 * 3600e3) return null;
  const hour = Number(new Date(x.time).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }));
  return { price: x.price, pct: (x.price / q.price - 1) * 100, label: hour < 10 ? 'vorbörslich' : 'nachbörslich', time: x.time };
}

module.exports = { startOfDay, endOfDay, is24h, dayQuote, dayPct, dayPosition, dayChart, lastSession, extended, STEP };
