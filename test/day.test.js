const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../src/core/day');

// Tuesday, 22 December 2026 in local time, whatever zone the tests run in
const at = (h, m = 0, d = 22) => new Date(2026, 11, d, h, m).getTime();
const mid = at(0);
const candles = (from, to, f) => { const out = []; for (let t = from; t < to; t += D.STEP) out.push([t, f(t)]); return out; };

test('day: a share that has not opened yet has not moved today', () => {
  const q = { price: 110, prevClose: 100, time: at(17, 30, 21), points: candles(at(9, 0, 21), at(17, 30, 21), () => 105), currency: 'EUR' };
  const d = D.dayQuote(q, mid);
  assert.equal(d.traded, false);
  assert.equal(d.base, 110);
  assert.equal(D.dayPct(q, at(0, 13)), 0, "yesterday's +10 % is over at midnight");
  assert.ok(Math.abs(D.dayPct(q, at(23, 0, 21)) - 10) < 1e-9, 'on the day itself it counts');
});

test('day: during the session the reference is the previous close, across midnight the price at midnight', () => {
  const share = { price: 103, prevClose: 100, time: at(12), points: candles(at(9), at(12), () => 102), currency: 'EUR' };
  assert.equal(D.dayQuote(share, mid).base, 100);
  const coin = { price: 90, prevClose: 50, time: at(12), points: candles(at(20, 0, 21), at(12), (t) => (t < mid ? 80 : 85)), currency: 'EUR' };
  const c = D.dayQuote(coin, mid);
  assert.equal(c.base, 80);
  assert.equal(c.at(at(6)), 85);
  assert.equal(c.at(at(12)), 90);
});

test('day chart: from 0 to 24 o\'clock, the line ends now, flat before the opening', () => {
  const now = at(12, 2);
  const q = { price: 104, prevClose: 100, time: at(12), points: candles(at(9), at(12), () => 102), currency: 'EUR' };
  const pos = { shares: 10, cost: 900, lots: [{ date: new Date(at(10, 0, 1)).toISOString(), shares: 10, costPerShare: 90 }] };
  const c = D.dayChart([D.dayPosition(pos, q, 'EUR', () => undefined, mid)], now);
  assert.equal(c.from, mid);
  assert.equal(c.to, at(0, 0, 23));
  assert.equal(c.points[0].t, mid);
  assert.equal(c.points.at(-1).t, now);
  assert.equal(c.baseline, 1000);
  assert.equal(c.points.find((p) => p.t === at(8, 55)).v, 1000);
  assert.equal(c.points.find((p) => p.t === at(9, 0)).v, 1020);
  assert.equal(c.points.at(-1).v, 1040);
  const frac = (c.points.at(-1).t - c.from) / (c.to - c.from);
  assert.ok(frac > 0.49 && frac < 0.51, 'at noon the line ends in the middle');
  assert.ok(D.dayChart([D.dayPosition(pos, q, 'EUR', () => undefined, mid)], mid + 30e3).points.length >= 2, 'just after midnight');
});

test('day: shares bought today count from their price, foreign prices with the rate of the hour', () => {
  const q = { price: 220, prevClose: 200, time: at(16), points: candles(at(9), at(16), () => 210), currency: 'USD' };
  const fx = { price: 1.1, prevClose: 1.0, time: at(16), points: candles(at(1), at(16), (t) => (t < at(12) ? 1.0 : 1.1)), currency: 'USD' };
  const pos = { shares: 3, cost: 0, lots: [{ date: new Date(at(10, 0, 1)).toISOString(), shares: 2, costPerShare: 150 }, { date: new Date(at(14)).toISOString(), shares: 1, costPerShare: 190 }] };
  const d = D.dayPosition(pos, q, 'EUR', () => fx, mid);
  assert.equal(d.start, 2 * 200 + 190, 'new money is part of the start, not a gain');
  assert.ok(Math.abs(d.end - 3 * 200) < 1e-9);
  assert.equal(d.at(at(10)), 2 * 210 + 190);
  // moved in from another depot today: not a purchase
  const moved = D.dayPosition({ shares: 1, lots: [{ date: new Date(at(8)).toISOString(), shares: 1, costPerShare: 50, moved: true }] }, { ...q, currency: 'EUR' }, 'EUR', () => undefined, mid);
  assert.equal(moved.end - moved.start, 20);
  // no rate: valued at cost, no change
  assert.deepEqual([d.priced, D.dayPosition({ shares: 1, cost: 77, lots: [] }, q, 'EUR', () => undefined, mid).end], [true, 77]);
});

test('day: the last trading day while exchanges are closed; crypto alone does not count as open', () => {
  const share = { value: 1100, price: 110, shares: 10, symbol: 'SAP.DE', quote: { price: 110, prevClose: 100, time: at(17, 30, 21) } };
  const coin = { value: 500, price: 500, shares: 1, symbol: 'BTC-EUR', quote: { price: 500, prevClose: 400, time: at(0, 10) } };
  const s = D.lastSession([share, coin], mid);
  assert.equal(s.day, '2026-12-21');
  assert.ok(Math.abs(s.abs - 100) < 1e-9);
  assert.ok(Math.abs(s.pct - (100 / 1500) * 100) < 1e-9);
  assert.equal(D.lastSession([{ ...share, quote: { ...share.quote, time: at(9, 5) } }, coin], mid), null);
  assert.equal(D.lastSession([coin], mid), null);
  assert.equal(D.is24h('BRK-B', 'EQUITY'), false);
  assert.equal(D.is24h('EURUSD=X'), true);
});

test('measuring: gain without new money, chained returns, spans', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/lib/measure.js'), 'utf8');
  const M = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
  const day = 864e5;
  const pts = [{ t: 0, v: 1000, n: 0 }, { t: 5 * day, v: 1100, n: 0 }, { t: 10 * day, v: 2150, n: 1000 }];
  const d = M.dietz(pts, 1, 2);
  assert.equal(d.flow, 1000);
  assert.equal(d.gain, 50);
  assert.ok(Math.abs(d.pct - (50 / 1100) * 100) < 1e-9);
  assert.equal(M.dietz(pts, 0, 2).gain, 150);
  assert.ok(Math.abs(M.chain(10, 21) - 10) < 1e-9, 'from +10 % to +21 % is +10 %, not +11 %');
  assert.equal(M.span(265 * 60e3, true), '4 Std. 25 Min.');
  assert.equal(M.span(12 * day), '12 Tage');
  assert.equal(M.span(152 * day), '5 Monate');
  assert.ok(Math.abs(M.perYear(21, 2 * 365.25 * day) - 10) < 1e-9);
  assert.equal(M.perYear(5, 30 * day), undefined);
});

test('measuring: new money can turn the value line against the result', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/lib/measure.js'), 'utf8');
  const M = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
  const day = 864e5, line = (...rows) => rows.map(([d, v, n]) => ({ t: d * day, v, n }));
  // 2,000 paid in on day 6, a loss of 800 over the whole time: the line rises all the same
  const buys = line([0, 10000, 0], [3, 9900, 0], [6, 11500, 2000], [9, 11200, 2000]);
  assert.deepEqual(M.turned(buys, 0, 9 * day), { flow: 2000, up: true });
  assert.equal(M.turned(buys, 0, 3 * day), null, 'no new money in this time');
  assert.equal(M.turned(line([0, 1000, 0], [5, 1200, 100]), 0, 5 * day), null, 'the depot gained and the line rises');
  assert.deepEqual(M.turned(line([0, 1000, 0], [5, 600, -500]), 0, 5 * day), { flow: -500, up: false }, 'sold more than bought');
  assert.equal(M.turned(buys, 20 * day, 30 * day), null, 'outside the chart');
  // the times of a phase lie between two points of a thinned-out chart
  assert.deepEqual(M.turned(buys, 0.4 * day, 9.3 * day), { flow: 2000, up: true });
});
