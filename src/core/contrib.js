'use strict';
/**
 * Where the return of a period came from: the gain of each position in the base currency
 * and its share of the depot's return in percentage points (Modified Dietz, the same idea as
 * the chart's money-weighted view). Dividends are not part of it, as in the chart.
 *
 * gain_i = value at the end - value at the start - bought + sold   (within the period)
 * pp_i   = gain_i / (value at the start + time-weighted net purchases) * 100
 */

/** Last close on or before `day` (series sorted ascending). */
function priceAt(series, day) {
  const s = series || [];
  let lo = 0, hi = s.length - 1, best;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid][0] <= day) { best = s[mid][1]; lo = mid + 1; } else hi = mid - 1;
  }
  return best;
}

const TRADES = ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'];
const dayMs = (k) => Date.parse(k + 'T00:00:00Z');

/**
 * @param {object} p
 * @param {object[]} p.transactions
 * @param {object} p.prices   key -> [[day, close in base currency]]
 * @param {string} p.from     first day of the period (YYYY-MM-DD)
 * @param {string} p.to       last day
 */
function contributions({ transactions, prices, from, to }) {
  const trades = (transactions || []).filter((t) => TRADES.includes(t.type) && t.key).sort((a, b) => a.date.localeCompare(b.date));
  const before = (k) => { const d = new Date(dayMs(k) - 864e5); return d.toISOString().slice(0, 10); };
  const start = before(from);
  const span = Math.max(1, (dayMs(to) - dayMs(start)) / 864e5);
  const per = {};
  const row = (k) => (per[k] ||= { key: k, shares0: 0, shares: 0, bought: 0, sold: 0, wflow: 0 });
  for (const t of trades) {
    const d = t.date.slice(0, 10);
    const r = row(t.key);
    const sign = t.type === 'BUY' || t.type === 'TRANSFER_IN' ? 1 : -1;
    if (d <= start) { r.shares0 += sign * t.shares; r.shares += sign * t.shares; continue; }
    if (d > to) continue;
    r.shares += sign * t.shares;
    const px = priceAt(prices[t.key], d);
    const money = t.type === 'BUY' ? (t.amount + t.fee) || t.shares * t.price
      : t.type === 'SELL' ? (t.amount - t.fee) || t.shares * t.price
        : t.shares * (px ?? t.price ?? 0); // transfers at market value
    const w = Math.max(0, (dayMs(to) - dayMs(d)) / 864e5) / span;
    if (sign > 0) { r.bought += money; r.wflow += money * w; } else { r.sold += money; r.wflow -= money * w; }
  }
  const rows = [];
  const unpriced = [];
  let v0 = 0, wflow = 0;
  for (const r of Object.values(per)) {
    const touched = Math.abs(r.shares0) > 1e-9 || r.bought || r.sold;
    if (!touched) continue;
    const p0 = priceAt(prices[r.key], start);
    const p1 = priceAt(prices[r.key], to);
    if ((Math.abs(r.shares0) > 1e-9 && p0 === undefined) || (Math.abs(r.shares) > 1e-9 && p1 === undefined)) { unpriced.push(r.key); continue; }
    const start0 = Math.max(0, r.shares0) * (p0 || 0);
    const end = Math.max(0, r.shares) * (p1 || 0);
    const gain = end - start0 - r.bought + r.sold;
    v0 += start0;
    wflow += r.wflow;
    rows.push({ key: r.key, start: start0, end, bought: r.bought, sold: r.sold, gain });
  }
  const base = v0 + wflow;
  const total = rows.reduce((s, r) => s + r.gain, 0);
  for (const r of rows) r.pp = base > 0 ? (r.gain / base) * 100 : 0;
  rows.sort((a, b) => b.gain - a.gain);
  return { rows, total, totalPct: base > 0 ? (total / base) * 100 : 0, base, unpriced };
}

module.exports = { contributions, priceAt };
