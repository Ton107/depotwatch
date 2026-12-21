'use strict';
// Tests for the 1.1 modules: risk classes, target allocation, tranche plans, decision checks,
// earnings records, the allowance optimizer and the behaviour mirror.
const test = require('node:test');
const assert = require('node:assert/strict');

const R = require('../src/core/risk');
const T = require('../src/core/targets');
const P = require('../src/core/tranches');
const C = require('../src/core/checks');
const E = require('../src/core/earnings');
const { harvestPlan, sharesForGain } = require('../src/core/taxplan');
const { analyzeBehavior } = require('../src/core/behavior');

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);
const DAY = 864e5;

/** Weekday series [[day, close]] from daily returns, starting 2026-01-05 (a Monday). */
function series(rets, start = 100) {
  const out = [];
  let t = Date.parse('2026-01-05T12:00:00Z');
  let p = start;
  out.push([new Date(t).toISOString().slice(0, 10), p]);
  for (const r of rets) {
    do { t += DAY; } while ([0, 6].includes(new Date(t).getUTCDay()));
    p *= 1 + r;
    out.push([new Date(t).toISOString().slice(0, 10), p]);
  }
  return out;
}

// ---------------------------------------------------------------- risk

test('risk: volatility, drawdown, beta', () => {
  const alt = Array.from({ length: 100 }, (_, i) => (i % 2 ? -0.01 : 0.01));
  const s = series(alt);
  const vol = R.volatility(R.returns(s));
  close(vol, 0.01 * Math.sqrt(252), 0.005);
  assert.ok(Number.isNaN(R.volatility(R.returns(series([0.01, -0.01])))), 'too few returns');

  const dd = R.drawdown([['a', 100], ['b', 120], ['c', 90], ['d', 110]]);
  close(dd.max, -0.25, 1e-9);
  assert.equal(dd.peakDay, 'b');
  assert.equal(dd.troughDay, 'c');
  close(dd.current, 110 / 120 - 1, 1e-9);

  const base = Array.from({ length: 60 }, (_, i) => Math.sin(i * 1.7) * 0.012);
  const b = series(base);
  const a = series(base.map((r) => 2 * r));
  const bc = R.betaCorr(a, b);
  close(bc.beta, 2, 0.05);
  close(bc.corr, 1, 0.001);
  assert.ok(Number.isNaN(R.betaCorr(series([0.01]), series([0.01])).beta), 'needs 30 common days');

  close(R.changeOver([['a', 100], ['b', 90], ['c', 80]], 2), -0.2, 1e-9);
});

test('risk: classification with floors and type rules', () => {
  assert.equal(R.classify({ assetClass: 'FUND', name: 'iShares Core MSCI World', vol: 0.14, mdd: -0.12 }).cls, 1);
  assert.equal(R.classify({ assetClass: 'STOCK', name: 'Allianz', vol: 0.12, mdd: -0.1 }).cls, 2, 'a single stock is at least class 2');
  assert.equal(R.classify({ assetClass: 'STOCK', vol: 0.3 }).cls, 3);
  assert.equal(R.classify({ assetClass: 'STOCK', vol: 0.5, mdd: -0.39 }).cls, 4);
  assert.equal(R.classify({ assetClass: 'STOCK', vol: 0.5, mdd: -0.55 }).cls, 5, 'a fall of more than half adds a class');
  assert.equal(R.classify({ assetClass: 'CRYPTO', vol: 0.3 }).cls, 5);
  assert.equal(R.classify({ assetClass: 'DERIVATIVE' }).cls, 5);
  assert.equal(R.classify({ assetClass: 'FUND', name: 'Leverage Shares 3x Nasdaq' }).cls, 5);
  const noData = R.classify({ assetClass: 'FUND', name: 'Xtrackers Euro Overnight Rate Swap' });
  assert.equal(noData.cls, 1);
  assert.equal(noData.basis, 'type');
  assert.match(R.classify({ assetClass: 'STOCK', vol: 0.3, mdd: -0.2 }).reason, /Schwankung 1 Jahr 30 %.*→ 3 Wachstum/);
});

test('risk: stress scenarios', () => {
  const rows = [
    { key: 'w', name: 'MSCI World', value: 5000, assetClass: 'FUND', quoteCurrency: 'EUR', beta: 1, cls: 1 },
    { key: 'n', name: 'NVIDIA', value: 2000, assetClass: 'STOCK', quoteCurrency: 'USD', beta: 1.8, cls: 4 },
    { key: 'b', name: 'Bitcoin', value: 1000, assetClass: 'CRYPTO', quoteCurrency: 'EUR', cls: 5 },
  ];
  const st = Object.fromEntries(R.stressTest(rows).map((s) => [s.id, s]));
  // market −20 %: 5000·1·0.2 + 2000·1.8·0.2 + 1000·1.6 (default crypto beta)·0.2
  close(st.market.loss, -(1000 + 720 + 320));
  // dollar −10 % (euro +10 %): NVIDIA fully, the world ETF about 70 %, each losing 1 − 1/1.1 ≈ 9 %
  close(st.usd.loss, -(2000 + 5000 * 0.7) * (1 - 1 / 1.1));
  assert.ok(R.stressTest(rows).every((s) => s.loss <= 0), 'every scenario is a loss');
  close(st.crypto.loss, -500);
  close(st.top.loss, -1500);
  close(st.speculative.loss, -(2000 + 1000) * 0.4);
  close(st.market.after, 8000 + st.market.loss);
});

// ---------------------------------------------------------------- targets

test('targets: questionnaire, normalizing', () => {
  const maxAnswers = Object.fromEntries(T.QUESTIONS.map((q) => [q.id, q.options.reduce((best, o, i, arr) => (o[1] > arr[best][1] ? i : best), 0)]));
  const top = T.profileFor(maxAnswers);
  assert.equal(top.score, T.MAX_SCORE);
  assert.equal(top.profile.id, 'spekulativ');
  assert.equal(T.profileFor({}).profile.id, 'sicher', 'missing answers count as cautious');
  const short = T.profileFor({ ...maxAnswers, horizon: 0 });
  assert.equal(short.profile.id, 'ausgewogen', 'a short horizon caps the profile');
  assert.ok(short.notes.length >= 1);

  const n = T.normalizeTargets({ 1: 2, 2: 1, 3: 1 });
  assert.equal(Object.values(n).reduce((a, b) => a + b, 0), 100);
  assert.equal(n[1], 50);
  assert.deepEqual(T.normalizeTargets({}), { 1: 100, 2: 0, 3: 0, 4: 0, 5: 0 });
  const odd = T.normalizeTargets({ 1: 1, 2: 1, 3: 1 });
  close(Object.values(odd).reduce((a, b) => a + b, 0), 100, 1e-9);
});

test('targets: allocation, savings plan without selling, rebalancing', () => {
  const rows = [
    { key: 'w', name: 'World', value: 6000 },
    { key: 'a', name: 'Allianz', value: 1000 },
    { key: 'n', name: 'NVIDIA', value: 3000 },
  ];
  const cls = { w: 1, a: 2, n: 4 };
  const classOf = (k) => cls[k];
  const targets = { 1: 50, 2: 30, 3: 10, 4: 10, 5: 0 };

  const alloc = T.classAllocation(rows, classOf, targets, 5);
  const c4 = alloc.find((c) => c.cls === 4);
  close(c4.pct, 30);
  assert.equal(c4.status, 'over');
  assert.equal(alloc.find((c) => c.cls === 2).status, 'under');

  const d = T.distribute(1000, rows, classOf, targets);
  assert.equal(d.lines.reduce((a, l) => a + l.amount, 0), 1000, 'whole euros, nothing lost');
  assert.ok(d.lines.every((l) => Number.isInteger(l.amount) && l.amount > 0));
  assert.ok(!d.lines.some((l) => l.cls === 4), 'an overweight class gets nothing');
  // class 2 has the largest gap (30 % of 11,000 − 1,000 = 2,300), class 3 has none yet (1,100)
  assert.ok(d.byClass[2] > d.byClass[3]);
  assert.ok(d.lines.some((l) => l.key === null && l.cls === 3), 'an empty class gets a "new position" line');

  const small = T.distribute(150, rows, classOf, targets, { minOrder: 100 });
  assert.ok(small.lines.every((l) => l.amount >= 100) || small.lines.length === 1);
  assert.equal(small.lines.reduce((a, l) => a + l.amount, 0), 150);

  const withTarget = T.distribute(500, [...rows, { key: 's', name: 'SAP', value: 1000 }], (k) => (k === 's' ? 2 : cls[k]), targets, { positionTargets: { s: 25 } });
  const sap = withTarget.lines.find((l) => l.key === 's');
  const alv = withTarget.lines.find((l) => l.key === 'a');
  assert.ok(sap && (!alv || sap.amount > alv.amount), 'per-position targets steer money inside a class');

  const rb = T.rebalanceTrades(rows, classOf, targets);
  close(rb.reduce((a, r) => a + r.trade, 0), 0, 1e-6);
  close(rb.find((r) => r.cls === 4).trade, -2000);
});

// ---------------------------------------------------------------- tranches

test('tranches: build, progress, next status', () => {
  const t = P.makeTranches({ budget: 1000, count: 3, mode: 'price', startPrice: 172.4, stepPct: 8 });
  assert.deepEqual(t.map((x) => x.level), [172.4, 158.61, 145.92]);
  close(t.reduce((a, x) => a + x.amount, 0), 1000, 1e-9);
  assert.deepEqual(t.map((x) => x.amount), [333.33, 333.33, 333.34]);
  assert.equal(P.roundPrice(0.012345), 0.01235);

  const time = P.makeTranches({ budget: 900, count: 3, mode: 'time', startDay: '2026-12-01', intervalDays: 30 });
  assert.deepEqual(time.map((x) => x.day), ['2026-12-01', '2026-12-31', '2027-01-30']);

  const plan = { createdAt: '2026-11-01T10:00:00Z', mode: 'price', tranches: t };
  const buys = [
    { id: 'old', date: '2026-10-01T10:00:00Z', amount: 500, price: 180, shares: 2.7 },
    { id: 'b1', date: '2026-11-03T10:00:00Z', amount: 333, price: 171, shares: 1.9 },
  ];
  const pr = P.planProgress(plan, buys);
  assert.equal(pr.doneCount, 1, 'purchases before the plan do not count');
  assert.equal(pr.tranches[0].tx.id, 'b1');
  assert.equal(pr.next.n, 2);
  assert.ok(!pr.complete);

  const st = P.nextStatus(plan, pr, 160);
  assert.equal(st.reached, false);
  close(st.distancePct, (160 / 158.61 - 1) * 100);
  assert.equal(P.nextStatus(plan, pr, 158).reached, true);

  const manual = P.planProgress({ ...plan, tranches: t.map((x, i) => (i === 0 ? { ...x, manualDone: true } : x)) }, buys);
  assert.equal(manual.doneCount, 2, 'a manually ticked tranche is skipped when buys are matched');
  assert.equal(manual.tranches[1].tx.id, 'b1');
});

// ---------------------------------------------------------------- decision checks

const rules = { maxPositionPct: 20, knifeDays: 5, knifeDropPct: 10, momentumPct: 15, earningsBlackoutDays: 5, minOrder: 100, fee: 1, tolerance: 5 };

test('checks: buying', () => {
  const fresh = C.buyChecks({ rules, amount: 500, isNew: true, weightAfter: 5, maxAmount: 2000 });
  assert.equal(fresh.find((x) => x.id === 'thesis').status, 'stop', 'no written thesis before the first buy');

  const list = C.buyChecks({
    rules, amount: 50, isNew: false, thesis: { has: true, killCount: 2, conviction: 4 },
    weightAfter: 24, maxAmount: 12.5, cls: 4, className: 'Offensiv', classTarget: 10, classPctAfter: 18,
    radar: 'beobachten', earningsDays: 3, changeN: -0.12, fee: 1,
  });
  const by = Object.fromEntries(list.map((x) => [x.id, x]));
  assert.equal(by.thesis.status, 'ok');
  assert.equal(by.weight.status, 'stop');
  assert.match(by.weight.detail, /12,5 €/);
  assert.equal(by.class.status, 'warn');
  assert.equal(by.radar.status, 'warn');
  assert.equal(by.earnings.status, 'warn');
  assert.equal(by.knife.status, 'warn');
  assert.equal(by.order.status, 'warn', 'below the minimum order');
  assert.equal(C.overall(list), 'stop');

  const rally = C.buyChecks({ rules, amount: 1000, thesis: { has: true, killCount: 1 }, changeN: 0.2 });
  assert.equal(rally.find((x) => x.id === 'fomo').status, 'warn');
  const calm = C.buyChecks({ rules: { ...rules, maxPositionPct: 0 }, amount: 1000, thesis: { has: true, killCount: 1 }, changeN: 0.01, weightAfter: 60 });
  assert.ok(!calm.some((x) => x.id === 'weight'), 'no limit, no weight check (funds)');
  assert.equal(C.overall(calm), 'ok');
});

test('checks: selling and the journal text', () => {
  assert.equal(C.sellChecks({ rules }).find((x) => x.id === 'reason').status, 'stop');
  const em = C.sellChecks({ rules, reason: 'emotion', thesis: { killCount: 2 }, gain: 300, taxableGain: 300, remainingAllowance: 1000, taxEstimate: 0 });
  assert.equal(C.overall(em), 'warn');
  assert.equal(em.find((x) => x.id === 'tax').status, 'ok');
  const kill = C.sellChecks({ rules, reason: 'kill', thesis: { killCount: 2 }, gain: -100, assetClass: 'STOCK', weightNow: 30, weightAfter: 10 });
  assert.equal(C.overall(kill), 'ok');
  assert.match(kill.find((x) => x.id === 'tax').detail, /Aktiengewinnen/);
  assert.ok(kill.some((x) => x.id === 'weight'));
  const crypto = C.sellChecks({ rules, reason: 'rebalance', assetClass: 'CRYPTO', cryptoShortShares: 0.1, cryptoFreeDay: '2027-02-01' });
  assert.match(crypto.find((x) => x.id === 'crypto').detail, /2027-02-01/);

  const txt = C.summaryText('buy', 'NVIDIA', [{ id: 'a', status: 'ok', title: 'Gut', detail: '' }, { id: 'b', status: 'warn', title: 'Achtung', detail: 'Details' }], 'Notiz: x');
  assert.equal(txt.split('\n')[0], 'Kauf NVIDIA – Check: mit Warnungen');
  assert.match(txt, /\[!\] Achtung: Details/);
  assert.match(txt, /Notiz: x$/);
});

// ---------------------------------------------------------------- earnings

test('earnings: TradingView and Yahoo records, merge, review', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const tv = E.fromTradingView({
    earnings_release_next_date: Date.parse('2027-02-24T21:00:00Z') / 1000,
    earnings_release_date: Date.parse('2026-12-17T07:00:00Z') / 1000,
    earnings_per_share_fq: 4.23, earnings_per_share_forecast_fq: 4.41, revenue_fq: 31.1e9, revenue_forecast_fq: 30.9e9,
    fundamental_currency_code: 'EUR',
  });
  assert.equal(tv.next, Date.parse('2027-02-24T21:00:00Z'), 'seconds become milliseconds');
  close(tv.epsSurprisePct, (4.23 - 4.41) / 4.41 * 100);
  close(tv.revSurprisePct, (31.1 - 30.9) / 30.9 * 100);
  assert.equal(tv.currency, 'EUR');

  const y = E.fromYahoo({
    calendarEvents: { earnings: { earningsDate: [{ raw: Date.parse('2027-01-28T21:00:00Z') / 1000 }], earningsAverage: { raw: 2.1 }, revenueAverage: { raw: 1e11 } } },
    earnings: { earningsChart: { quarterly: [{ actual: { raw: 1.9 }, estimate: { raw: 2 } }] }, financialCurrency: 'USD' },
  }, now);
  assert.equal(y.next, Date.parse('2027-01-28T21:00:00Z'));
  assert.equal(y.epsEst, 2.1);
  close(y.epsSurprisePct, -5);

  // an old "next" date that has passed becomes the "last" one
  const m = E.merge({ next: now - 10 * DAY, epsEst: 1 }, { epsActual: 1.1 }, now);
  assert.equal(m.next, undefined);
  assert.equal(m.last, now - 10 * DAY);
  assert.equal(m.epsEst, 1, 'values the new source lacks are kept');
  assert.equal(m.epsActual, 1.1);

  const rec = { last: now - 3 * DAY };
  assert.equal(E.reviewDue(rec, [], { now }), true);
  assert.equal(E.reviewDue(rec, [{ template: 'earnings', date: '2026-12-19T10:00:00Z' }], { now }), false);
  assert.equal(E.reviewDue(rec, [{ template: 'earnings', date: '2026-12-01T10:00:00Z' }], { now }), true, 'an older review does not count');
  assert.equal(E.reviewDue({ last: now - 40 * DAY }, [], { now }), false, 'too long ago');

  const ev = E.earningsEvent({ key: 'k', symbol: 'ALV.DE', name: 'Allianz', ms: Date.parse('2027-03-15T07:00:00Z'), record: { epsEst: 4.4 } });
  assert.equal(ev.kind, 'earnings');
  assert.equal(ev.title, 'Quartalszahlen Allianz');
  assert.equal(ev.epsEst, 4.4);
});

// ---------------------------------------------------------------- taxes

test('taxplan: allowance optimizer with FIFO and fund exemption', () => {
  const lots = [{ date: '2024-01-10', shares: 10, costPerShare: 100 }, { date: '2025-01-10', shares: 10, costPerShare: 150 }];
  const r = sharesForGain(lots, 160, 1, 300);
  close(r.shares, 5);
  close(r.taxable, 300);
  assert.ok(r.reached);
  const all = sharesForGain(lots, 160, 1, Infinity);
  close(all.taxable, 10 * 60 + 10 * 10);
  assert.equal(all.reached, false);

  const now = Date.parse('2026-12-20T12:00:00Z');
  const plan = harvestPlan({
    positions: [
      { key: 'etf', name: 'World', assetClass: 'FUND', lots: [{ date: '2023-03-01', shares: 20, costPerShare: 80 }] },
      { key: 'stk', name: 'Allianz', assetClass: 'STOCK', lots: [{ date: '2024-05-01', shares: 3, costPerShare: 300 }] },
      { key: 'los', name: 'Verlierer', assetClass: 'STOCK', lots: [{ date: '2024-05-01', shares: 10, costPerShare: 50 }] },
      { key: 'btc', name: 'Bitcoin', assetClass: 'CRYPTO', lots: [{ date: '2025-06-01', shares: 0.01, costPerShare: 60000 }, { date: '2026-06-01', shares: 0.01, costPerShare: 90000 }] },
    ],
    priceNow: { etf: 120, stk: 370, los: 30, btc: 81500 },
    remaining: 500, now,
  });
  // fund: 20 × 40 = 800 gain, 560 taxable after the 30 % exemption → covers the whole 500 alone
  assert.equal(plan.suggestions.length, 1);
  assert.equal(plan.suggestions[0].key, 'etf');
  close(plan.suggestions[0].taxable, 500);
  close(plan.suggestions[0].shares, 500 / (40 * 0.7));
  assert.ok(plan.suggestions[0].fundExemption);
  close(plan.leftAfter, 0);
  assert.equal(plan.losses[0].key, 'los');
  close(plan.losses[0].loss, -200);
  close(plan.crypto[0].freeShares, 0.01);
  assert.equal(plan.crypto[0].next.day, '2027-06-02');
});

// ---------------------------------------------------------------- behaviour

test('behavior: disposition effect, sales afterwards, fees', () => {
  const tx = (id, date, type, key, shares, price, fee = 1) => ({ id, date: date + 'T10:00:00Z', type, key, shares, price, amount: shares * price, fee, currency: 'EUR' });
  const txs = [
    tx('1', '2024-01-01', 'BUY', 'win1', 10, 10), tx('2', '2024-02-01', 'SELL', 'win1', 10, 15),
    tx('3', '2024-01-01', 'BUY', 'win2', 10, 10), tx('4', '2024-02-15', 'SELL', 'win2', 10, 14),
    tx('5', '2024-01-01', 'BUY', 'los1', 10, 10), tx('6', '2025-01-01', 'SELL', 'los1', 10, 6),
    tx('7', '2024-01-01', 'BUY', 'los2', 10, 10), tx('8', '2025-03-01', 'SELL', 'los2', 10, 7),
    tx('9', '2024-03-01', 'BUY', 'tiny', 1, 50), tx('10', '2024-03-02', 'BUY', 'tiny', 1, 50), tx('11', '2024-03-03', 'BUY', 'tiny', 1, 50),
  ];
  const r = analyzeBehavior({ txs, priceNow: { win1: 20, win2: 18, los1: 5, los2: 8 } });
  assert.equal(r.holding.winners, 2);
  assert.equal(r.holding.losers, 2);
  assert.ok(r.holding.losersDays > r.holding.winnersDays * 1.5);
  assert.ok(r.insights.some((i) => /Dispositionseffekt/.test(i.text)));
  assert.equal(r.salesSummary.compared, 4);
  assert.equal(r.salesSummary.rose, 3);
  assert.equal(r.fees.total, 11);
  assert.equal(r.fees.smallBuys, 7);
  assert.ok(r.insights.some((i) => /unter 200 €/.test(i.text)));
});

// ---------------------------------------------------------------- key events
const KE = require('../src/core/keyevents');

test('keyevents: finds the big day, ignores own trades away from the close', () => {
  // 80 calm days, one crash day for A (−10 %), and a buy of B far above its close
  const days = [];
  let t = Date.parse('2026-01-05T00:00:00Z');
  while (days.length < 81) { const k = new Date(t).toISOString().slice(0, 10); if (![0, 6].includes(new Date(t).getUTCDay())) days.push(k); t += DAY; }
  const wiggle = (i) => 1 + Math.sin(i * 1.3) * 0.004;
  const pa = days.map((k, i) => [k, 100 * wiggle(i) * (i >= 60 ? 0.9 : 1)]);
  const pb = days.map((k, i) => [k, 50 * wiggle(i + 7)]);
  const txs = [
    { id: '1', date: days[0] + 'T10:00:00Z', type: 'BUY', key: 'A', shares: 10, price: 100, amount: 1000, fee: 0 },
    { id: '2', date: days[0] + 'T10:00:00Z', type: 'BUY', key: 'B', shares: 20, price: 50, amount: 1000, fee: 0 },
    // bought at 80 while the close is 50: the depot "loses" on paper, but that is no market event
    { id: '3', date: days[40] + 'T10:00:00Z', type: 'BUY', key: 'B', shares: 10, price: 80, amount: 800, fee: 0 },
  ];
  const { buildHistory } = require('../src/core/history');
  const { points } = buildHistory({ transactions: txs, prices: { A: pa, B: pb }, to: days[days.length - 1] });
  const r = KE.depotKeyEvents({ points, transactions: txs, prices: { A: pa, B: pb }, names: { A: 'Alpha', B: 'Beta' }, max: 3 });
  assert.equal(r.events.length, 1, JSON.stringify(r.events.map((e) => e.day)));
  const ev = r.events[0];
  assert.equal(ev.day, days[60]);
  assert.equal(ev.contrib[0].key, 'A');
  close(ev.contrib[0].ret, 0.9 * wiggle(60) / wiggle(59) - 1, 1e-9);
  close(ev.gain, ev.contrib.reduce((a, c) => a + c.gain, 0), 1e-6);
  assert.ok(ev.ret < -0.04);

  const sec = KE.securityKeyEvents(pa, { max: 3 });
  assert.equal(sec.events.length, 1);
  assert.equal(sec.events[0].day, days[60]);
});

test('keyevents: trade markers and macro ranking', () => {
  const txs = [
    { date: '2026-01-05T10:00:00Z', type: 'BUY', key: 'A', shares: 10, amount: 1000 },
    { date: '2026-02-05T10:00:00Z', type: 'BUY', key: 'A', shares: 5, amount: 500 },
    { date: '2026-03-05T10:00:00Z', type: 'SELL', key: 'A', shares: 5, amount: 600 },
    { date: '2026-04-05T10:00:00Z', type: 'SELL', key: 'A', shares: 10, amount: 1300 },
    { date: '2026-04-05T11:00:00Z', type: 'BUY', key: 'B', shares: 1, amount: 100 },
  ];
  const m = KE.tradeMarkers(txs, { A: 'Alpha', B: 'Beta' });
  assert.deepEqual(m.map((x) => x.kind), ['new', 'buy', 'sell', 'mixed']);
  assert.ok(m[3].items.find((x) => x.key === 'A').last);
  assert.ok(m[3].items.find((x) => x.key === 'B').first);
  assert.equal(KE.tradeMarkers(txs, {}, '2026-03-01').length, 2);

  const ranked = KE.rankMacro([
    { title: 'Ifo-Geschäftsklima', importance: 3 },
    { title: 'Kerninflation', orig: 'Core Inflation Rate YoY', importance: 3 },
    { title: 'Einzelhandel', importance: 2 },
  ]);
  assert.deepEqual(ranked.map((e) => e.title), ['Kerninflation', 'Ifo-Geschäftsklima']);
});

// ---------------------------------------------------------------- logos
const DOM = require('../src/core/domains');

test('domains: website for the logo from ISIN, name, fund issuer and Yahoo website', () => {
  assert.equal(DOM.guessDomain('Apple Inc.', 'US0378331005', 'STOCK'), 'apple.com');
  assert.equal(DOM.guessDomain('Vanguard FTSE All-World U.ETF', 'IE00BK5BQT80', 'FUND'), 'vanguard.com');
  assert.equal(DOM.guessDomain('Xtrackers Artificial Intelligence & Big Data', 'IE00BGV5VN51', 'FUND'), 'dws.com');
  assert.equal(DOM.guessDomain('Intel Corp.'), 'intel.com');
  assert.equal(DOM.guessDomain('Artificial Intelligence Fund'), '', '"intel" must not match "intelligence"');
  assert.equal(DOM.guessDomain('Ethereum', 'ETH', 'CRYPTO'), 'ethereum.org');
  assert.equal(DOM.guessDomain('Unbekannte Firma AG', 'DE000XXXXXX0', 'STOCK'), '');
  assert.equal(DOM.fromWebsite('https://investor.apple.com/overview'), 'apple.com');
  assert.equal(DOM.fromWebsite('http://www.bp.co.uk'), 'bp.co.uk');
  assert.equal(DOM.fromWebsite('not a url'), '');
  assert.equal(DOM.issuerDomain('iShares'), 'ishares.com');
});

// ---------------------------------------------------------------- calendar levels
const CAL = require('../src/core/calendar');

test('calendar: top events are the chosen rate decisions and the earnings of large positions', () => {
  const ev = [
    { id: 'fed', kind: 'macro', region: 'US', orig: 'Fed Interest Rate Decision', title: 'Fed-Zinsentscheid', day: '2027-01-27', time: '20:00', importance: 3 },
    { id: 'ecb', kind: 'macro', region: 'EU', orig: 'ECB Interest Rate Decision', title: 'EZB-Zinsentscheid', day: '2027-01-29', time: '14:15', importance: 3 },
    { id: 'dfr', kind: 'macro', region: 'EU', orig: 'Deposit Facility Rate', title: 'EZB-Einlagenzins', day: '2027-01-29', time: '14:15', importance: 3 },
    { id: 'min', kind: 'macro', region: 'US', orig: 'FOMC Minutes', title: 'Fed-Protokoll', day: '2027-01-07', time: '20:00', importance: 3 },
    { id: 'cpi', kind: 'macro', region: 'US', orig: 'Inflation Rate YoY', title: 'Inflationsrate', day: '2027-01-13', time: '14:30', importance: 3 },
    { id: 'big', kind: 'earnings', key: 'A', day: '2027-02-25', importance: 2 },
    { id: 'small', kind: 'earnings', key: 'B', day: '2027-02-26', importance: 2 },
    { id: 'watch', kind: 'earnings', key: null, watch: true, day: '2027-02-26', importance: 1 },
  ];
  const r = CAL.rankEvents(ev, { weights: { A: 14, B: 3 } });
  assert.deepEqual(CAL.byLevel(r, 'top').map((e) => e.id), ['fed', 'ecb', 'big'], 'one EZB line, no minutes, CPI only if chosen');
  assert.equal(r.find((e) => e.id === 'big').importance, 3);
  assert.equal(r.find((e) => e.id === 'small').importance, 2);
  assert.equal(r.find((e) => e.id === 'watch').importance, 1);
  assert.deepEqual(CAL.byLevel(CAL.rankEvents(ev, { top: ['cpi'], weights: { A: 14, B: 3 }, earningsWeight: 2 }), 'top').map((e) => e.id), ['cpi', 'big', 'small']);
  assert.equal(CAL.byLevel(r, 'important').length, 6);
});

// ---------------------------------------------------------------- built-in securities
const CAT = require('../src/core/catalog');

test('catalog: suggestions by name, ISIN, WKN and ticker; own entries first', () => {
  assert.equal(CAT.search('nvid')[0].isin, 'US67066G1040');
  assert.equal(CAT.search('A0RPWH')[0].symbol, 'EUNL.DE');
  assert.equal(CAT.search('716460')[0].name, 'SAP', 'German WKN follows from the ISIN');
  assert.equal(CAT.search('muench')[0].isin, 'DE0008430026');
  assert.equal(CAT.search('x').length, 0);
  const own = CAT.search('nvidia', [{ name: 'NVIDIA Corp.', isin: 'US67066G1040', symbol: 'NVDA', key: 'US67066G1040', source: 'Im Depot' }]);
  assert.equal(own.length, 1);
  assert.equal(own[0].source, 'Im Depot');
  assert.equal(own[0].wkn, '918422', 'the built-in list fills the WKN');
  assert.equal(CAT.wknOf('DE0007030009'), '703000');
  assert.equal(CAT.wknOf('US0378331005'), '');
});

// ---------------------------------------------------------------- company figures
const FUND = require('../src/core/fundamentals');

test('fundamentals: history order, margins per quarter, industry comparison and digest', () => {
  const tv = {
    industry: 'Semiconductors', sector: 'Electronic Technology', gross_margin: 70, after_tax_margin: 50, price_earnings_ttm: 40,
    total_revenue_fq: 100, total_revenue_fq_h: [100, 90, 80, 70, 50, 45], gross_profit_fq_h: [72, 63, 56, 49, 35, 31], net_income_fq_h: [50, 45, 40, 35, 25, 22],
    earnings_per_share_diluted_fq_h: [2, 1.8, 1.6, 1.4, 1, 0.9], fundamental_currency_code: 'USD',
  };
  const f = FUND.combine(FUND.fromTradingView(tv), null);
  assert.equal(f.quarters[0].revenue, 100);
  assert.equal(f.quarters[0].grossMargin, 72);
  assert.equal(f.quarters[0].revenueYoY, 100, 'against the quarter a year before');
  // oldest-first history is turned around
  const rev = FUND.fromTradingView({ ...tv, total_revenue_fq_h: [...tv.total_revenue_fq_h].reverse() });
  assert.equal(rev.quarters[0].revenue, 100);
  const peers = FUND.peerMedian([{ gross_margin: 40, price_earnings_ttm: 20 }, { gross_margin: 50, price_earnings_ttm: 25 }, { gross_margin: 60, price_earnings_ttm: -5 }, { gross_margin: 45, price_earnings_ttm: 30 }]);
  assert.equal(peers.median.grossMargin, 47.5);
  assert.equal(peers.median.pe, 25, 'negative P/E left out');
  const rows = FUND.compare(f, peers);
  const gm = rows.find((r) => r.id === 'grossMargin');
  assert.equal(gm.stronger, 1);
  assert.equal(FUND.relText(gm), 'deutlich darüber');
  assert.equal(FUND.relText(rows.find((r) => r.id === 'pe')), 'deutlich teurer');
  assert.match(FUND.thesisBlock(f, peers, { day: '21.12.2026' }), /Bruttomarge: 70,0 % \(Branche 47,5 %\)/);
  const d = FUND.earningsDigest({ fund: f, earnings: { last: 1, revActual: 100, revSurprisePct: 2, epsActual: 2, epsEstLast: 1.9, epsSurprisePct: 5.3, revEst: 110, currency: 'USD' }, reaction: { pct: -3 } });
  assert.ok(d.points.some((p) => /2,0 % über der Erwartung/.test(p)));
  assert.ok(d.points.some((p) => /Bruttomarge im Quartal 72,0 %/.test(p)));
  assert.ok(d.points.some((p) => /\+10,0 % zum gerade gemeldeten Quartal/.test(p)));
  assert.ok(d.points.some((p) => /Kursreaktion: −3,0 %/.test(p)));
  // a quarter history that lags behind the release is not mixed in
  const lag = FUND.earningsDigest({ fund: f, earnings: { last: 1, revActual: 130 } });
  assert.ok(!lag.points.some((p) => /Bruttomarge/.test(p)));
  assert.match(FUND.digestText(d, { thesis: { kpis: ['Bruttomarge'], kill: ['Marge < 60 %'] } }), /Bruttomarge: …[\s\S]*Marge < 60 %: unberührt/);
});

// ---------------------------------------------------------------- own data providers
const PROV = require('../src/services/providers');
const fakeSvc = require('../src/demo/fake-services');

test('providers: adapters read their formats, errors are classified, symbols mapped', async () => {
  const call = (url, o) => fakeSvc.providerHttp(new URL(url).toString() + (o.keyParam ? `&${o.keyParam}=k12345678` : ''), { headers: o.keyHeader ? { [o.keyHeader]: 'k12345678' } : {} })
    .then((r) => { const j = JSON.parse(r.data); const e = PROV.classify('x', r.status, j); if (e) throw e; return j; });
  for (const id of PROV.ORDER) {
    const P = PROV.PROVIDERS[id];
    const r = await P.fundamentals(P.symbol('AAPL', { usOnly: true }), call);
    assert.ok(Number.isFinite(r.m.netMargin) && r.m.netMargin > 20 && r.m.netMargin < 30, `${id}: margins in percent`);
    assert.ok(r.epsHistory.length >= 4, `${id}: per-share history`);
  }
  assert.equal(PROV.PROVIDERS.eodhd.symbol('SAP.DE'), 'SAP.XETRA');
  assert.equal(PROV.PROVIDERS.eodhd.symbol('AAPL'), 'AAPL.US');
  assert.equal(PROV.PROVIDERS.alphavantage.symbol('SAP.DE'), 'SAP.DEX');
  assert.equal(PROV.PROVIDERS.alphavantage.symbol('7203.T'), null);
  assert.equal(PROV.PROVIDERS.finnhub.symbol('SAP.DE', { usOnly: true }), null);
  assert.equal(PROV.PROVIDERS.finnhub.symbol('BRK-B', { usOnly: true }), 'BRK.B');
  assert.equal(PROV.classify('fmp', 200, { 'Error Message': 'Limit Reach . Please upgrade your plan' }).kind, 'limit');
  assert.equal(PROV.classify('alphavantage', 200, { Information: 'We have detected your API key as ... standard API rate limit is 25 requests per day.' }).until, 'day');
  assert.equal(PROV.classify('finnhub', 429, '').kind, 'limit');
  assert.equal(PROV.classify('finnhub', 401, { error: 'Invalid API key' }).kind, 'auth');
  assert.equal(PROV.classify('fmp', 402, { 'Error Message': 'Premium Query Parameter: This value set for symbol is not available under your current subscription' }).kind, 'unsupported');
  assert.equal(PROV.classify('fmp', 200, [{ symbol: 'AAPL' }]), null);
});

// ---------------------------------------------------------------- kill criteria
const KILL = require('../src/core/killcheck');

test('kill criteria: measurable ones are recognized and checked against the figures', () => {
  assert.deepEqual(KILL.parse('Bruttomarge fällt unter 60 %'), { figure: 'grossMargin', label: 'Bruttomarge', unit: '%', op: 'below', threshold: 60, quarters: 1, quarterly: 'grossMargin', currency: '' });
  assert.equal(KILL.parse('Umsatzwachstum zwei Quartale in Folge unter 20 %').quarters, 2);
  assert.equal(KILL.parse('Bruttomarge dauerhaft unter 60 %').quarters, 2);
  assert.equal(KILL.parse('KGV über 50').op, 'above');
  assert.equal(KILL.parse('Umsatz schrumpft').threshold, 0);
  assert.equal(KILL.parse('Großkunden wechseln zu eigenen Chips'), null);
  assert.equal(KILL.parse('Dividende wird gekürzt'), null);
  const data = { m: { grossMargin: 72, pe: 48 }, quarters: [{ grossMargin: 58, revenueYoY: 18 }, { grossMargin: 61, revenueYoY: 19 }, { grossMargin: 70, revenueYoY: 25 }] };
  const ev = (t) => KILL.evaluate(KILL.parse(t), { data, price: { base: 118, local: 140 } }).status;
  assert.equal(ev('Bruttomarge fällt unter 60 %'), 'verletzt', 'the latest quarter counts');
  assert.equal(ev('Bruttomarge zwei Quartale in Folge unter 60 %'), 'wackelt', 'only one of two quarters');
  assert.equal(ev('Umsatzwachstum zwei Quartale in Folge unter 20 %'), 'verletzt');
  assert.equal(ev('KGV über 50'), 'wackelt', 'close to the threshold');
  assert.equal(ev('KGV über 60'), 'ok');
  assert.equal(ev('Kurs fällt unter 120 €'), 'verletzt');
  assert.equal(ev('Kurs fällt unter 120 $'), 'ok', 'dollar criterion against the price in dollars');
  assert.equal(KILL.evaluate(KILL.parse('Eigenkapitalrendite unter 10 %'), { data }).status, 'unbekannt');
});

// ---------------------------------------------------------------- update notice
const UPD = require('../src/core/updates');

test('updates: version comparison and the right download', () => {
  assert.equal(UPD.newer('1.10.0', '1.9.3'), true);
  assert.equal(UPD.newer('v1.4.0', '1.4.0'), false);
  assert.equal(UPD.newer('1.4.0', '1.5.0'), false);
  const assets = ['Depotwatch-1.5.0-mac-arm64.dmg', 'Depotwatch-1.5.0-mac-x64.dmg', 'Depotwatch-Setup-1.5.0.exe', 'Depotwatch-1.5.0-x86_64.AppImage']
    .map((name) => ({ name, url: 'https://github.com/Ton107/depotwatch/releases/download/v1.5.0/' + name }));
  assert.equal(UPD.pickAsset(assets, 'darwin', 'arm64').name, 'Depotwatch-1.5.0-mac-arm64.dmg');
  assert.equal(UPD.pickAsset(assets, 'darwin', 'x64').name, 'Depotwatch-1.5.0-mac-x64.dmg');
  assert.equal(UPD.pickAsset(assets, 'win32', 'x64').name, 'Depotwatch-Setup-1.5.0.exe');
  assert.equal(UPD.pickAsset([{ name: 'x.dmg', url: 'https://evil.example/x.dmg' }], 'darwin', 'arm64'), null, 'only GitHub downloads');
});

// ---------------------------------------------------------------- contributions
const CONTRIB = require('../src/core/contrib');

test('contributions: gains per position add up to the period result; new money is not a gain', () => {
  const tx = (date, type, key, shares, price) => ({ date: date + 'T10:00:00Z', type, key, shares, price, amount: shares * price, fee: 0 });
  const transactions = [tx('2026-01-02', 'BUY', 'A', 10, 100), tx('2026-01-02', 'BUY', 'B', 10, 100), tx('2026-06-01', 'BUY', 'A', 10, 120), tx('2026-09-01', 'SELL', 'B', 10, 80)];
  const prices = {
    A: [['2026-01-02', 100], ['2026-06-01', 120], ['2026-06-30', 110], ['2026-12-20', 130]],
    B: [['2026-01-02', 100], ['2026-09-01', 80], ['2026-12-20', 90]],
  };
  const c = CONTRIB.contributions({ transactions, prices, from: '2026-07-01', to: '2026-12-20' });
  const A = c.rows.find((r) => r.key === 'A'), B = c.rows.find((r) => r.key === 'B');
  assert.equal(A.gain, 20 * (130 - 110));
  assert.equal(B.gain, 10 * 80 - 10 * 100, 'sold at 80 after starting the period at 100');
  assert.ok(Math.abs(c.rows.reduce((a, r) => a + r.pp, 0) - c.totalPct) < 1e-9);
  const all = CONTRIB.contributions({ transactions, prices, from: '2026-01-02', to: '2026-12-20' });
  assert.equal(all.rows.find((r) => r.key === 'A').gain, 20 * 130 - 2200, 'the second buy is not a gain');
});
