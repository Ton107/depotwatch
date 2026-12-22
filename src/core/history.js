'use strict';
/**
 * Rebuilds the portfolio's value day by day from the real transaction history,
 * computes the time-weighted return and simulates the same cash flows in a benchmark.
 *
 * Prices come in as { key: [[ 'YYYY-MM-DD', closeInBaseCurrency ], ...] } (sorted).
 * Positions without prices (e.g. turbo certificates) are carried at cost and reported.
 */
const { holdingsTimeline, EPS } = require('./ledger');

const DAY = 864e5;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (k, n) => dayKey(Date.parse(k + 'T00:00:00Z') + n * DAY);

/** Returns a function day -> last known price on or before that day (or undefined). */
function priceLookup(series) {
  const s = series || [];
  let i = 0;
  let last;
  return (k) => {
    // calls come in ascending day order
    while (i < s.length && s[i][0] <= k) { last = s[i][1]; i++; }
    return last;
  };
}

/** First known price of a series (used before the first quote exists). */
const firstPrice = (series) => (series && series.length ? series[0][1] : undefined);

/**
 * @param {object} p
 * @param {object[]} p.transactions
 * @param {object} p.prices        key -> [[day, close]]
 * @param {object} [p.benchmark]   [[day, close]] in base currency
 * @param {string} [p.from]        first day to output (default: first trade day)
 * @param {string} [p.to]          last day (default: today)
 */
function buildHistory({ transactions, prices, benchmark, from, to }) {
  const steps = holdingsTimeline(transactions);
  if (!steps.length) return { points: [], unpriced: [] };
  const trades = transactions.filter((t) => ['BUY', 'SELL', 'TRANSFER_IN', 'TRANSFER_OUT'].includes(t.type));
  const start = steps[0].day;
  const end = to || dayKey(Date.now());
  const keys = [...new Set(trades.map((t) => t.key))];
  const lookups = Object.fromEntries(keys.map((k) => [k, priceLookup(prices[k])]));
  const bLookup = benchmark ? priceLookup(benchmark) : null;

  // per-day trade flows and running cost basis (average cost, incl. fees)
  const flowByDay = new Map();
  const costEvents = new Map();
  {
    const shares = {}, cost = {};
    for (const t of trades.slice().sort((a, b) => a.date.localeCompare(b.date))) {
      const k = t.date.slice(0, 10);
      let flow = 0;
      if (t.type === 'BUY' || t.type === 'TRANSFER_IN') {
        const c = (t.amount + t.fee) || t.shares * t.price;
        shares[t.key] = (shares[t.key] || 0) + t.shares; cost[t.key] = (cost[t.key] || 0) + c;
        flow = t.type === 'BUY' ? c : c; // a transfer-in adds value like a buy, so it counts as a flow
      } else {
        const sh = Math.min(t.shares, shares[t.key] || 0);
        const avg = shares[t.key] > EPS ? cost[t.key] / shares[t.key] : 0;
        shares[t.key] = (shares[t.key] || 0) - sh; cost[t.key] = (cost[t.key] || 0) - avg * sh;
        if (shares[t.key] <= EPS) { shares[t.key] = 0; cost[t.key] = 0; }
        flow = t.type === 'SELL' ? -(t.amount - t.fee) : -(avg * sh);
      }
      flowByDay.set(k, (flowByDay.get(k) || 0) + flow);
      costEvents.set(k, { ...cost });
    }
  }

  const unpriced = new Set();
  const points = [];
  let stepIdx = 0;
  let held = {};
  let costNow = {};
  let prevValue = 0;
  let twr = 1;
  let bUnits = 0;
  let bTwrBase;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    while (stepIdx < steps.length && steps[stepIdx].day <= k) { held = steps[stepIdx].shares; stepIdx++; }
    if (costEvents.has(k)) costNow = costEvents.get(k);
    let value = 0;
    for (const key of keys) {
      const q = held[key] || 0;
      const px = lookups[key](k);
      if (q <= EPS) continue;
      if (px === undefined) {
        // no quote yet: use the first quote if there is one later, else carry at cost
        const fp = firstPrice(prices[key]);
        if (fp !== undefined) value += q * fp;
        else { value += costNow[key] || 0; unpriced.add(key); }
      } else value += q * px;
    }
    const flow = flowByDay.get(k) || 0;
    if (prevValue > EPS) {
      const r = (value - flow) / prevValue;
      if (Number.isFinite(r) && r > 0) twr *= r;
    }
    const invested = Object.values(costNow).reduce((a, b) => a + b, 0);
    const pt = { day: k, value, invested, flow, twr: twr - 1 };
    if (bLookup) {
      const bp = bLookup(k) ?? firstPrice(benchmark);
      if (bp) {
        bUnits += flow / bp;
        if (bUnits < 0) bUnits = 0;
        if (bTwrBase === undefined) bTwrBase = bp;
        pt.bench = bUnits * bp;
        pt.benchTwr = bp / bTwrBase - 1;
      }
    }
    points.push(pt);
    prevValue = value;
  }
  const out = from ? points.filter((p) => p.day >= from) : points;
  return { points: out, unpriced: [...unpriced] };
}

/**
 * Re-bases a slice of the history so the chart can show "performance in this range":
 * the time-weighted return from the first point of the slice.
 */
function sliceReturns(points) {
  if (!points.length) return [];
  const b0 = 1 + points[0].twr;
  const bb0 = points[0].benchTwr !== undefined ? 1 + points[0].benchTwr : undefined;
  let netIn = 0; // money paid in (buys, transfers in) minus money taken out after the first day of the slice
  return points.map((p, i) => ({
    netIn: i ? (netIn += p.flow || 0) : 0,
    day: p.day,
    value: p.value,
    invested: p.invested,
    ret: (1 + p.twr) / b0 - 1,
    benchRet: bb0 !== undefined && p.benchTwr !== undefined ? (1 + p.benchTwr) / bb0 - 1 : undefined,
    bench: p.bench,
  }));
}

/**
 * Compares each open position with "the same money in the benchmark on the same days":
 * every remaining FIFO lot is replayed into the benchmark at its purchase date. Positions
 * bought before the known index prices begin are left out instead of using a later price.
 */
function benchmarkByPosition(openPositions, benchmark, todayValueByKey) {
  if (!benchmark || !benchmark.length) return {};
  const look = (k) => {
    let v;
    for (const [d, px] of benchmark) { if (d <= k) v = px; else break; }
    // a few days of tolerance: the first price may follow a weekend or a holiday
    return v ?? (Date.parse(benchmark[0][0]) - Date.parse(k) <= 7 * 864e5 ? benchmark[0][1] : undefined);
  };
  const bNow = benchmark[benchmark.length - 1][1];
  const out = {};
  for (const p of openPositions) {
    let benchValue = 0, cost = 0, known = true;
    for (const lot of p.lots) {
      const c = lot.shares * lot.costPerShare;
      const bp = look(lot.date.slice(0, 10));
      if (!bp) known = false;
      if (!bp || !c) continue;
      benchValue += (c / bp) * bNow;
      cost += c;
    }
    const value = todayValueByKey[p.key];
    if (!known || !cost || value === undefined) continue;
    out[p.key] = { cost, benchValue, value, diff: value - benchValue, benchPct: benchValue / cost - 1, posPct: value / cost - 1 };
  }
  return out;
}

/** Thins a long daily series to at most n points, always keeping the last one. */
function downsample(points, n = 400) {
  if (points.length <= n) return points;
  const step = points.length / n;
  const out = [];
  for (let i = 0; i < n - 1; i++) out.push(points[Math.floor(i * step)]);
  out.push(points[points.length - 1]);
  return out;
}

module.exports = { buildHistory, sliceReturns, benchmarkByPosition, downsample, dayKey, addDays, priceLookup };
