'use strict';
// Tests for the chart comparison, the market phases and the causes of single days.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core/compare');
const P = require('../src/core/phases');
const K = require('../src/core/keyevents');
const I = require('../src/core/indexfamily');
const { benchmarkByPosition } = require('../src/core/history');

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);
const DAY = 864e5;
const day = (from, n) => new Date(Date.parse(from + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

test('compare: holding periods, also bought again and same-day trades', () => {
  const t = (date, type, shares) => ({ date, type, shares, key: 'A' });
  const p = C.heldPeriods([t('2026-05-01T10:00:00Z', 'BUY', 2), t('2026-01-05T09:00:00Z', 'BUY', 5), t('2026-02-10T12:00:00Z', 'SELL', 3), t('2026-03-01T12:00:00Z', 'SELL', 2)]);
  assert.deepEqual(p, [{ from: '2026-01-05T09:00:00Z', to: '2026-03-01T12:00:00Z' }, { from: '2026-05-01T10:00:00Z', to: null }]);
  const at = (iso, daily) => C.heldAt(p, Date.parse(iso), daily);
  assert.equal(at('2026-03-01T20:00:00Z', true), true, 'the day of the sale counts in daily charts');
  assert.equal(at('2026-03-01T20:00:00Z', false), false, 'but not after the sale in a short chart');
  assert.equal(at('2026-04-01T12:00:00Z', true), false);
  assert.equal(at('2026-06-01T12:00:00Z', true), true);
  assert.equal(C.edges(p, Date.parse('2026-02-01'), Date.parse('2026-06-01'), true).length, 2);
});

test('compare: depot over a week with a purchase in between', () => {
  const start = Date.parse('2026-12-14T00:00:00Z'), H = 3600e3;
  const flat = { points: [[start + 9 * H, 100], [start + 33 * H, 110], [start + 57 * H, 121]], prevClose: 100 };
  const price = C.inBase(C.windowPrices(flat, null, start, start + 96 * H), 1, null);
  close(price.base, 100);
  const pts = C.depotWindow({
    txs: [
      { key: 'A', type: 'BUY', date: '2026-12-01T10:00:00Z', shares: 10, price: 90, amount: 900, fee: 0 },
      { key: 'A', type: 'BUY', date: new Date(start + 40 * H).toISOString(), shares: 10, price: 110, amount: 1100, fee: 0 },
    ],
    assets: { A: price }, times: [10, 34, 41, 58].map((h) => start + h * H), start,
  });
  close(pts[0].v, 1000);
  const last = pts[pts.length - 1];
  close(last.v, 2420);
  close(last.n, 1100);
  close(last.r, 21, 1e-6); // two rises of 10 %, whatever was paid in
});

test('phases: list is in order and complete', () => {
  P.PHASES.forEach((p, i, all) => {
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(p.from) && p.from < p.to, p.title);
    assert.ok(!i || all[i - 1].from <= p.from, p.title);
    assert.ok(p.title && p.short && p.reason && Math.abs(p.dir) === 1);
  });
});

test('phases: ends move to the real high and low, sell-offs are found in the index', () => {
  // a calm index with one fall of 12 % from day 60 to day 80 and a full recovery
  const s = [];
  for (let i = 0; i < 160; i++) {
    const f = i <= 60 ? 1 + i * 0.0005 : i <= 80 ? 1.03 * (1 - 0.12 * (i - 60) / 20) : Math.min(1.05, 1.03 * 0.88 * (1 + 0.006 * (i - 80)));
    s.push([day('2027-01-04', i), 100 * f]);
  }
  const off = P.sellOffs(s, { min: 0.07 });
  assert.equal(off.length, 1);
  assert.equal(off[0].from, day('2027-01-04', 60));
  assert.equal(off[0].to, day('2027-01-04', 80));
  close(off[0].ret, -0.12, 1e-9);
  assert.equal(P.sellOffs(s, { min: 0.15 }).length, 0);
  const x = P.snap(s, { from: day('2027-01-04', 57), to: day('2027-01-04', 82), dir: -1 });
  assert.deepEqual([x.from, x.to], [off[0].from, off[0].to]);
  assert.equal(P.snap(s, { from: '2020-02-19', to: '2020-03-23', dir: -1 }), null, 'before the prices begin');
});

test('phases: the strongest win, none overlap', () => {
  const r = P.pickPhases([
    { from: '2026-01-01', to: '2026-01-20', score: 0.05 }, { from: '2026-01-10', to: '2026-02-01', score: 0.1 },
    { from: '2026-02-01', to: '2026-02-20', score: 0.04 }, { from: '2026-05-01', to: '2026-05-20', score: 0.01 },
  ], 2);
  assert.deepEqual(r.map((x) => x.score), [0.1, 0.04]);
});

test('phases: only what hit both the market and the depot counts', () => {
  const fall = { dir: -1 }, rise = { dir: 1 }, shock = { dir: -1, shock: true };
  const depot = (p, own, bench) => P.hits(p, { depot: true, own, bench });
  assert.equal(depot(fall, -0.08, -0.04), true, 'the depot fell a lot, the index went along');
  assert.equal(depot(fall, -0.03, -0.05), true, 'the index fell a lot, the depot went along');
  assert.equal(depot(fall, -0.03, -0.03), false, 'neither moved much');
  assert.equal(depot(fall, -0.12, -0.01), false, 'one position did it: the reason of the market explains nothing');
  assert.equal(depot(fall, -0.12, 0.02), false, 'the index rose');
  assert.equal(depot(rise, -0.01, 0.06), false, 'a rally the depot did not take part in');
  assert.equal(depot(rise, 0.03, 0.06), true);
  assert.equal(depot(fall, -0.08, undefined), true, 'without an index the depot decides');
  assert.equal(depot(shock, -0.012, -0.02), true);
  assert.equal(depot(shock, -0.004, -0.02), false);
  const share = (p, own, bench) => P.hits(p, { depot: false, own, bench });
  assert.equal(share(fall, -0.15, -0.03), true);
  assert.equal(share(fall, -0.15, -0.01), false, 'the market did not move along');
  assert.equal(share({ dir: -1, only: /sap/i }, -0.15, 0.01), true, 'not needed for a phase of one industry');
  assert.equal(share(fall, -0.08, -0.06), false);
});

test('phases: the topic of the headlines, or none', () => {
  const iran = ['Iran-Krieg: Dax fällt', 'Börse bricht ein, Ölpreis springt nach Angriff auf Iran', 'Straße von Hormus: Kursrutsch', 'Israel und Iran: Anleger fliehen', 'Dax schließt tief im Minus', 'Nahost-Konflikt belastet Börsen'];
  assert.equal(P.topicOf(iran).title, 'Konflikt in Nahost');
  assert.equal(P.topicOf(['Zölle: Dax rutscht ab', 'Strafzölle treffen Autowerte', 'Trump droht mit Zöllen', 'Zollstreit eskaliert', 'Handelskrieg: Börse im Minus', 'Dax aktuell']).title, 'Zölle und Handelsstreit');
  assert.equal(P.topicOf(['Dax fällt', 'Börse im Minus', 'Kursrutsch', 'Anleger verkaufen', 'Minus am Freitag', 'Tief im Rot']), null);
  assert.equal(P.topicOf(iran.slice(0, 3)), null, 'too few headlines');
});

test('causes: only surprises and rate changes that fit the move explain a day', () => {
  const e = (region, orig, actual, forecast, previous) => ({ region, orig, title: orig, importance: 3, actual, forecast, previous, day: '2026-06-10' });
  // the old behaviour: any British rate decision became the headline
  assert.equal(K.macroCause(e('UK', 'BoE Interest Rate Decision', '3.5%', '3.75%', '3.75%'), 0.02), null);
  assert.equal(K.macroCause(e('US', 'Fed Interest Rate Decision', '3.75%', '3.75%', '3.75%'), -0.02), null, 'no change');
  assert.equal(K.macroCause(e('US', 'Fed Interest Rate Decision', '4.25%', '4.25%', '4%'), 0.02), null, 'a hike does not explain a rise');
  assert.equal(K.macroCause(e('US', 'Fed Interest Rate Decision', '4.25%', '4.25%', '4%'), -0.02).title, 'Fed erhöht den Leitzins');
  assert.match(K.macroCause(e('JP', 'BoJ Interest Rate Decision', '1.5%', '1.25%', '1.25%'), -0.03).detail, /1,25 % auf 1,5 %, überraschend/);
  assert.equal(K.macroCause(e('US', 'Inflation Rate YoY', '3.4%', '3.4%', '3.1%'), -0.02), null, 'as expected');
  assert.equal(K.macroCause(e('US', 'Inflation Rate YoY', '3.4%', '3.1%', '3.1%'), -0.02).title, 'US-Inflation höher als erwartet');
  assert.equal(K.macroCause(e('US', 'Inflation Rate YoY', '3.4%', '3.1%', '3.1%'), 0.02), null, 'does not fit a rise');
  assert.equal(K.macroCause(e('US', 'Non Farm Payrolls', '12K', '110K', '95K'), -0.02).detail, '12.000 neue Stellen statt 110.000');
  assert.equal(K.macroCause(e('DE', 'Ifo Business Climate', '80', '90', '89'), -0.02), null);
  const best = K.bestMacroCause([e('EU', 'Inflation Rate YoY Flash', '2.6%', '2.2%', '2.1%'), e('US', 'Core Inflation Rate YoY', '3.6%', '3.3%', '3.3%'), e('UK', 'Inflation Rate YoY', '5%', '3%', '3%')], -0.02);
  assert.equal(best.title, 'US-Inflation höher als erwartet');
});

test('causes: what a period did to the depot', () => {
  const days = [
    { day: '2026-03-02', ret: -0.02, gain: -200, contrib: [{ key: 'A', name: 'A', ret: -0.04, gain: -200 }] },
    { day: '2026-03-03', ret: -0.01, gain: -98, contrib: [{ key: 'A', name: 'A', ret: -0.01, gain: -48 }, { key: 'B', name: 'B', ret: -0.02, gain: -50 }] },
    { day: '2026-03-04', ret: 0.05, gain: 480, contrib: [] },
  ];
  const x = K.spanImpact(days, '2026-03-01', '2026-03-03');
  close(x.ret, 0.98 * 0.99 - 1);
  close(x.gain, -298);
  close(x.contrib[0].ret, 0.96 * 0.99 - 1);
  assert.equal(K.spanImpact(days, '2025-01-01', '2025-02-01'), null);
});

test('index comparison: the same index is recognised, variations are not', () => {
  const world = { symbol: 'EUNL.DE', name: 'iShares Core MSCI World' };
  const fund = (key, name, symbol) => ({ key, name, symbol, assetClass: 'FUND' });
  assert.ok(I.isBenchmark(fund('IE00B4L5Y983', 'Core MSCI World USD (Acc)', 'IWDA.AS'), world), 'same fund on another exchange');
  assert.ok(I.isBenchmark(fund('IE00BJ0KDQ92', 'Xtrackers MSCI World 1C', 'XDWD.DE'), world), 'same index from another provider');
  assert.ok(I.isBenchmark(fund('IE00B4L5Y983', 'Core MSCI World USD (Acc)', 'EUNL.DE'), { symbol: 'URTH', name: 'MSCI World' }));
  assert.ok(!I.isBenchmark(fund('IE00BF4RFH31', 'iShares MSCI World Small Cap', 'IUSN.DE'), world));
  assert.ok(!I.isBenchmark(fund('IE00BK5BQT80', 'Vanguard FTSE All-World', 'VWCE.DE'), world));
  assert.ok(!I.isBenchmark({ key: 'US67066G1040', name: 'NVIDIA', symbol: 'NVDA', assetClass: 'STOCK' }, world));
});

test('index comparison: purchases before the first index price are left out', () => {
  const bench = [['2026-06-01', 100], ['2026-06-02', 110]];
  const lot = (date) => ({ date, shares: 1, costPerShare: 50 });
  const r = benchmarkByPosition([{ key: 'A', lots: [lot('2026-05-30')] }, { key: 'B', lots: [lot('2025-01-10'), lot('2026-06-02')] }], bench, { A: 60, B: 120 });
  close(r.A.benchValue, 55); // the weekend before is fine
  assert.equal(r.B, undefined, 'a later index price must not stand in for the missing one');
});
