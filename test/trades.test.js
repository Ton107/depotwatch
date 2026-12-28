'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T = require('../src/core/trade');
const C = require('../src/core/checks');
const { Store } = require('../src/main/store');
const { Engine } = require('../src/main/engine');
const fake = require('../src/demo/fake-services');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} statt ${b}`);
const DAY = 864e5;
const CSV = fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8');
async function makeEngine() {
  const notes = [];
  const engine = new Engine({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'dw-t-'))), services: fake, notify: (t, b, go) => notes.push([t, b, go]) });
  engine.importText('s.csv', CSV);
  await engine.resolveSymbols();
  await engine.refreshQuotes();
  notes.length = 0;
  return { engine, notes };
}
const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ------------------------------------------------------------------ pure numbers
test('trade: ratio, size by risk, amounts after fees', () => {
  // 20,000 € depot, 1 % risk = 200 €, 6 € risk per share: (200 - 2) / 6 = 33 shares
  const p = T.plan({ entry: 100, stop: 94, target: 112, depot: 20000, riskPct: 1, minCrv: 2, fee: 1 });
  near(p.crv, 2);
  near(p.stopPct, -6);
  near(p.targetPct, 12);
  assert.equal(p.proposed, 33);
  assert.equal(p.shares, 33);
  assert.equal(p.limitedBy, 'risk');
  near(p.amount, 3300);
  near(p.loss, 200);
  near(p.win, 394);
  near(p.crvNet, 1.97);
  near(p.lossPct, 1);
  near(p.needRate, 100 / 2.97);
  near(p.targetMin, 112);
  near(p.entryMax, 100);
  assert.deepEqual(p.errors, []);
});

test('trade: the limit per security, whole shares, parts of a coin, another currency', () => {
  const a = T.plan({ entry: 100, stop: 94, target: 112, depot: 20000, riskPct: 1, maxAmount: 1550 });
  assert.equal(a.proposed, 15);
  assert.equal(a.limitedBy, 'weight');
  // one share already risks more than allowed
  const b = T.plan({ entry: 5000, stop: 4500, target: 6000, depot: 20000, riskPct: 1 });
  assert.equal(b.proposed, 0);
  assert.equal(b.shares, undefined);
  assert.equal(b.amount, undefined);
  const c = T.plan({ entry: 80000, stop: 74000, target: 92000, depot: 20000, riskPct: 1, fractional: true });
  near(c.proposed, 0.033);
  // 160 $ at 0.85 € each, 10 $ risk per share = 8.50 €
  const d = T.plan({ entry: 160, stop: 150, target: 180, fx: 0.85, depot: 20000, riskPct: 1 });
  assert.equal(d.proposed, 23);
  near(d.amount, 23 * 160 * 0.85);
  near(d.loss, 23 * 8.5 + 2);
  // a chosen number wins over the proposal
  assert.equal(T.plan({ entry: 100, stop: 94, target: 112, shares: 5, depot: 20000 }).shares, 5);
});

test('trade: levels in the wrong order or missing are named', () => {
  assert.match(T.problems({ entry: 100, stop: 105, target: 120 })[0], /Stop muss unter/);
  assert.match(T.problems({ entry: 100, stop: 95, target: 99 })[0], /Ziel muss über/);
  assert.match(T.problems({ entry: 100, stop: '', target: 120 })[0], /fehlt der Stop/);
  assert.match(T.problems({})[0], /fehlt der Einstieg/);
  const p = T.plan({ entry: 100, stop: 105, target: 120, depot: 1000 });
  assert.ok(Number.isNaN(p.crv));
  assert.equal(p.shares, undefined);
  assert.equal(T.checks({ plan: p, rules: { minCrv: 2 } })[0].status, 'stop');
});

test('trade: proposal under a support and at a resistance, without bending the target to the rule', () => {
  const zones = [{ price: 95, touches: 4 }, { price: 99.5, touches: 2 }, { price: 103, touches: 3 }, { price: 109, touches: 5 }];
  const s = T.suggest({ price: 100, atr: 2, zones, minCrv: 2 });
  near(s.stop, 94.5);                          // 99.5 would lie within the noise of a day
  near(s.target, 108.8);                       // 103 is closer than the stop
  near(T.crv(100, s.stop, s.target), 1.6);     // honest, although the rule asks for 2
  assert.match(s.why.stop, /95,00 €.*4-mal/);
  assert.match(s.why.target, /109,00 €.*5-mal/);
  assert.deepEqual(s.targets.map((t) => t.kind), ['zone', 'zone', 'rule']);
  near(s.targets.at(-1).price, 111);
  // a stop of one's own changes the ratios of the proposed targets
  near(T.suggest({ price: 100, atr: 2, zones, stop: 97, minCrv: 2 }).targets[1].crv, 8.8 / 3);
  // no zones: two daily ranges, target from the rule and said so
  const free = T.suggest({ price: 100, atr: 2, zones: [], minCrv: 2 });
  near(free.stop, 96);
  near(free.target, 108);
  assert.match(free.why.target, /keinen Widerstand.*selbst einschätzen/);
  // an entry above a resistance (breakout) makes it a support
  near(T.suggest({ price: 100, entry: 106, atr: 2, zones, minCrv: 2 }).stop, 102.5);
  assert.equal(T.suggest({ price: 0 }), null);
});

test('trade: rules in the decision check', () => {
  const rules = { minCrv: 2, tradeRiskPct: 1 }, ids = (l) => Object.fromEntries(l.map((x) => [x.id, x.status]));
  const good = T.checks({ plan: T.plan({ entry: 100, stop: 94, target: 115, depot: 20000 }), rules, atr: 2, trigger: 'Ausbruch über 99' });
  assert.deepEqual(ids(good), { crv: 'ok', stop: 'ok', risk: 'ok', setup: 'ok' });
  const low = T.checks({ plan: T.plan({ entry: 100, stop: 94, target: 106, depot: 20000 }), rules, atr: 2 });
  assert.equal(ids(low).crv, 'stop');
  assert.match(low[0].detail, /Einstieg bis 98,00 €/);
  assert.equal(ids(low).setup, 'warn');
  // just missed is not rounded up to the rule
  assert.equal(T.checks({ plan: T.plan({ entry: 100, stop: 95, target: 109.9, depot: 20000 }), rules, atr: 2 })[0].title, 'Chance-Risiko 1,98 : 1, deine Regel verlangt 2 : 1');
  assert.equal(T.checks({ plan: T.plan({ entry: 100, stop: 95, target: 110, depot: 20000 }), rules, atr: 2 })[0].status, 'ok');
  const tight = T.checks({ plan: T.plan({ entry: 100, stop: 99, target: 103, depot: 20000 }), rules, atr: 2, trigger: 'x' });
  assert.equal(ids(tight).stop, 'warn');
  const big = T.plan({ entry: 100, stop: 94, target: 115, shares: 80, depot: 20000 });
  assert.equal(ids(T.checks({ plan: big, rules, atr: 2, trigger: 'x' })).risk, 'stop'); // 2.4 % of the depot
  assert.match(T.checks({ plan: big, rules, atr: 2, trigger: 'x' }).find((x) => x.id === 'risk').detail, /33 Stück/);
  assert.equal(ids(T.checks({ plan: T.plan({ entry: 100, stop: 94, target: 115, shares: 45, depot: 20000 }), rules, atr: 2, trigger: 'x' })).risk, 'warn');
  // fees eat a small trade
  const small = T.checks({ plan: T.plan({ entry: 100, stop: 95, target: 110, shares: 2, depot: 20000 }), rules, atr: 2, trigger: 'x' });
  assert.equal(ids(small).crv, 'warn');
  // rules switched off
  assert.equal(ids(T.checks({ plan: T.plan({ entry: 100, stop: 94, target: 106, depot: 20000, minCrv: 0 }), rules: { minCrv: 0, tradeRiskPct: 0 }, atr: 2 })).crv, 'info');
  // what lies on the way
  const way = T.checks({ plan: T.plan({ entry: 100, stop: 94, target: 115, depot: 20000 }), rules, atr: 2, zones: [{ price: 107, touches: 3 }], high: 110, trigger: 'x' });
  assert.match(way.find((x) => x.id === 'path').title, /107,00 €/);
  assert.match(way.find((x) => x.id === 'newhigh').title, /110,00 €/);
});

test('trade: progress in R and place on the bar', () => {
  const t = { entry: 100, stop: 95, stop0: 95, target: 115, shares: 10 };
  const p = T.progress(t, 110);
  near(p.r, 2);
  near(p.pct, 10);
  near(p.place.price, 0.75);
  near(p.place.entry, 0.25);
  assert.equal(p.state, 'run');
  assert.equal(T.progress(t, 95).state, 'stop');
  assert.equal(T.progress(t, 116).state, 'target');
  // a raised stop keeps the risk of the start as the measure
  const u = T.progress({ ...t, stop: 105 }, 110);
  near(u.r, 2);
  near(u.locked, 1);
  // the price actually paid counts
  near(T.progress({ ...t, fill: 101 }, 107).r, 1);
  assert.equal(T.progress(t, undefined).price, undefined);
});

test('trade: outcomes and discipline', () => {
  const t = (x) => ({ entry: 100, stop: 95, stop0: 95, target: 115, shares: 10, day: '2026-03-02', status: 'closed', log: [], exits: [{ day: '2026-03-12', price: x, shares: 10 }] });
  const kind = (x, more) => { const o = T.outcome({ ...t(x), ...more }); return [o.kind, o.kept]; };
  assert.deepEqual(kind(115), ['target', true]);
  assert.deepEqual(kind(113.6), ['target', true]);
  assert.deepEqual(kind(95), ['stop', true]);
  assert.deepEqual(kind(92, { hitDay: '2026-03-12' }), ['stop', true]);          // gap on the day itself: nobody's fault
  assert.deepEqual(kind(92, { hitDay: '2026-03-09' }), ['late', false]);         // three days too late
  assert.deepEqual(kind(107, { stop: 107 }), ['trail', true]);
  assert.deepEqual(kind(104), ['early', false]);
  assert.deepEqual(kind(95, { log: [{ kind: 'lowered' }] }), ['stop', false]);
  const o = T.outcome(t(115));
  near(o.r, 3);
  near(o.money, 150 - 2);
  assert.equal(o.days, 10);
  // two sales, another currency
  const two = T.outcome({ ...t(0), fxIn: 0.9, exits: [{ day: '2026-03-10', price: 110, shares: 5, fx: 0.9 }, { day: '2026-03-15', price: 100, shares: 5, fx: 0.8 }] });
  near(two.r, 1);
  near(two.money, 5 * 110 * 0.9 + 5 * 100 * 0.8 - 1000 * 0.9 - 3);
  assert.equal(two.end, '2026-03-15');
});

test('trade: statistics say the one thing that matters', () => {
  const mk = (price, more = {}) => ({ status: 'closed', entry: 100, stop: 95, stop0: 95, target: 115, shares: 10, day: '2026-03-02', log: [], exits: [{ day: '2026-03-12', price, shares: 10 }], ...more });
  assert.equal(T.stats([]), null);
  assert.match(T.stats([mk(115), mk(95)]).text, /ab etwa zehn/);
  const s = T.stats([mk(115), mk(115), mk(95), mk(95), mk(95), { status: 'open' }]);
  assert.equal(s.count, 5);
  near(s.rate, 40);
  near(s.avgR, 0.6);
  near(s.winR, 3);
  near(s.lossR, -1);
  assert.equal(s.kept, 5);
  assert.match(s.text, /\+0,6 R/);
  const late = { hitDay: '2026-03-05' };
  assert.match(T.stats([mk(115), mk(88, late), mk(90, late), mk(95), mk(115)]).text, /Bei 2 von 5 Trades hast du den Stop nicht eingehalten/);
  assert.match(T.stats([mk(102), mk(103), mk(95), mk(102), mk(95)]).text, /mit kleinem Gewinn beendet/);
  // the same trade counts once, even if the stop was lowered and missed
  assert.equal(T.stats([mk(88, { ...late, log: [{ kind: 'lowered' }] }), mk(95), mk(95), mk(95), mk(95)]).broken, 1);
});

test('trade: bookings that belong to it', () => {
  const t = { status: 'planned', createdAt: '2026-03-02T10:00:00Z', day: '2026-03-02', shares: 10, exits: [] };
  const buy = { id: 'b1', type: 'BUY', date: '2026-03-03T09:00:00Z', price: 101, shares: 10, currency: 'EUR' }, sell = { id: 's1', type: 'SELL', date: '2026-03-20T09:00:00Z', price: 113, shares: 25, currency: 'EUR' };
  const old = { ...buy, id: 'b0', date: '2026-02-20T09:00:00Z' };
  assert.equal(T.offer(t, [old]), null);
  assert.equal(T.offer(t, [old, buy, sell]).id, 'b1');
  const open = { ...t, status: 'open', tx: 'b1' };
  assert.deepEqual(T.offer(open, [old, buy, sell]), { kind: 'sell', id: 's1', day: '2026-03-20', price: 113, shares: 10, currency: 'EUR' });
  assert.equal(T.offer({ ...open, ignored: ['s1'] }, [old, buy, sell]), null);
  assert.equal(T.offer({ ...open, status: 'closed' }, [sell]), null);
  // written down three days after the purchase
  const late = { ...t, status: 'open', day: '2026-03-06' };
  assert.equal(T.offer(late, [old, buy]).id, 'b1');
  assert.equal(T.offer({ ...late, shares: 7 }, [old, buy]), null);
  assert.equal(T.offer({ ...late, status: 'planned' }, [old, buy]), null);
});

// ------------------------------------------------------------------ engine
const NVDA = 'US67066G1040';

test('engine: the form gets price, proposal and number of shares, in euros or in the currency of the exchange', async () => {
  const { engine } = await makeEngine();
  const d = await engine.tradeDraft({ key: NVDA, fresh: true });
  assert.equal(d.currency, 'EUR');
  assert.equal(d.quoteCurrency, 'USD');
  near(d.price, 172.4 / 1.165, 0.01);
  near(d.plan.entry, 147.98, 0.011);
  assert.ok(d.idea.why.stop && d.idea.why.target);
  assert.ok(d.plan.stop < d.plan.entry && d.plan.entry < d.plan.target);
  assert.ok(d.plan.lossPct <= 1.0001);
  const u = await engine.tradeDraft({ key: NVDA, currency: 'USD', fresh: true });
  near(u.price, 172.4, 0.01);
  near(u.atr * u.fx, d.atr, 0.01);
  near(u.plan.crv, d.plan.crv, 0.05);
  // the same number of shares and the same amount, whatever the currency
  near(u.plan.amount / u.plan.shares, d.plan.amount / d.plan.shares, 0.05);
  // only the numbers of the form, nothing filled in behind the user's back
  const own = await engine.tradeDraft({ key: NVDA, entry: 148, stop: 140 });
  assert.match(own.plan.errors[0], /fehlt das Ziel/);
  assert.ok(own.idea.targets.length);
  await assert.rejects(engine.tradeDraft({ key: 'XX' }), /Kurssymbol/);
});

test('engine: prices in pence and Hong Kong dollars', async () => {
  const { engine } = await makeEngine();
  const now = Date.now(), q = (price, currency) => ({ price, currency, prevClose: price, time: now, points: [], fetched: now });
  Object.assign(engine.quotes, { 'RR.L': q(1150, 'GBp'), 'EURGBP=X': q(0.87, 'GBP'), '3750.HK': q(480, 'HKD'), 'EURHKD=X': q(9.1, 'HKD') });
  const pound = engine.priceFor('RR.L', 'GBP'), euro = engine.priceFor('RR.L', 'EUR'), hk = engine.priceFor('3750.HK', 'EUR');
  near(pound.price, 11.5);
  near(euro.price, 11.5 / 0.87);
  near(pound.price * pound.fx, euro.price);
  near(1150 * pound.k, 11.5);
  near(hk.price, 480 / 9.1);
  near(480 * hk.k, hk.price);
  near(engine.convert(100, 'EUR', 'HKD'), 910);
  assert.deepEqual(engine.priceFor('RR.L', 'XYZ'), {}); // unknown rate: no price instead of a wrong one
  const t = await engine.saveTrade({ symbol: 'RR.L', currency: 'GBP', entry: 11.5, stop: 10.8, target: 13.1, shares: 20, trigger: 'x' });
  engine.quotes['RR.L'].price = 1075;
  const v = engine.snapshot().trades.list[0];
  near(v.now.r, -0.75 / 0.7);
  near(v.gain, (-0.75 / 0.87) * 20);
  assert.equal(v.now.state, 'stop');
  engine.closeTrade(t.id, { price: 10.75 });
  assert.match(engine.journal.at(-1).text, /−17 €|−19 €/);
  assert.match(engine.journal.at(-1).text, /am selben Tag/);
});

test('engine: decision check for a swing trade uses the trade rules instead of the thesis', async () => {
  const { engine } = await makeEngine();
  const trade = { currency: 'EUR', entry: 148, stop: 137, target: 175, shares: 5, trigger: 'Rücksetzer an die 200-Tage-Linie' };
  const r = await engine.decisionCheck({ key: NVDA, side: 'buy', trade });
  const ids = r.checks.map((x) => x.id);
  assert.ok(ids.includes('crv') && ids.includes('risk') && ids.includes('setup'));
  assert.ok(!ids.includes('thesis') && !ids.includes('value'));
  assert.equal(r.checks.find((x) => x.id === 'crv').status, 'ok');
  near(r.facts.amount, 740);
  near(r.trade.plan.crv, 27 / 11);
  // the long-term check is unchanged
  const long = await engine.decisionCheck({ key: NVDA, side: 'buy', amount: 500 });
  assert.ok(long.checks.some((x) => x.id === 'thesis') && !long.checks.some((x) => x.id === 'crv'));
  assert.equal(long.trade, null);
});

test('engine: from the waiting plan to the finished trade', async () => {
  const { engine, notes } = await makeEngine();
  const q = engine.quotes.NVDA, set = (eur) => { q.price = eur * 1.165; q.time = Date.now(); };
  const t = await engine.saveTrade({ key: NVDA, currency: 'EUR', entry: 140, stop: 130, target: 165, shares: 10, trigger: 'Rücksetzer auf 140', waiting: true });
  assert.equal(t.status, 'planned');
  assert.equal(t.dir, 'down');
  const j = engine.journal.at(-1);
  assert.equal(j.kind, 'decision');
  assert.equal(j.title, 'Swing-Trade geplant: 10 Stück ab 140,00 €');
  assert.match(j.text, /^Einstieg 140,00 €, Stop 130,00 €, Ziel 165,00 €, 10 Stück, Chance-Risiko 2,5 : 1\./);
  assert.match(j.text, /Auslöser: Rücksetzer auf 140/);
  assert.match(j.text, /Dagegen sprach beim Check:\n– /);
  assert.doesNotMatch(j.text, /\[✓\]/);
  assert.equal(engine.checkTrades(), false);

  // entry reached: one message
  set(139.5);
  engine.checkTrades(); engine.checkTrades();
  assert.equal(notes.length, 1);
  assert.match(notes[0][0], /Einstieg erreicht: NVIDIA/);
  assert.match(notes[0][1], /10 Stück, Stop 130,00 €, Ziel 165,00 €/);
  assert.deepEqual(notes[0][2], { view: 'position', key: NVDA });

  // missed it: the message comes again after the price has clearly left the entry
  set(142); engine.checkTrades(); set(139.9); engine.checkTrades();
  assert.equal(notes.length, 1);
  set(146); engine.checkTrades(); set(139.5); engine.checkTrades();
  assert.equal(notes.length, 2);
  notes.length = 1;

  engine.fillTrade(t.id, { price: 139.6, shares: 12 });
  let v = engine.snapshot().trades.list[0];
  assert.equal(v.status, 'open');
  near(v.now.r, (139.5 - 139.6) / 9.6, 1e-3);
  near(v.atRisk, 12 * 9.6, 1e-6);

  // the stop can go up without a word, down only with a reason
  set(152);
  engine.moveTrade(t.id, { stop: 139.6 });
  assert.throws(() => engine.moveTrade(t.id, { stop: 153 }), /schon unter diesem Stop/);
  assert.throws(() => engine.moveTrade(t.id, { stop: 131 }), /Schreib auf, warum/);
  assert.throws(() => engine.moveTrade(t.id, { target: 139 }), /über dem Stop/);
  assert.equal(engine.trades[0].log.length, 1);
  v = engine.snapshot().trades.list[0];
  near(v.now.locked, 0, 1e-9);

  // a live price has to hold before it counts
  set(139);
  const now = Date.now();
  engine.checkTrades({ live: true, now });
  engine.checkTrades({ live: true, now: now + 1000 });
  assert.equal(notes.length, 1);
  set(141);
  engine.checkTrades({ live: true, now: now + 15e3 });
  set(139);
  engine.checkTrades({ live: true, now: now + 30e3 });
  assert.equal(notes.length, 1);
  engine.checkTrades({ live: true, now: now + 45e3 });
  assert.equal(notes.length, 2);
  assert.match(notes[1][0], /Stop erreicht/);
  assert.match(notes[1][1], /Depotwatch verkauft nichts selbst/);

  // the check before the sale knows the plan
  const sale = await engine.decisionCheck({ key: NVDA, side: 'sell', reason: 'stop' });
  assert.equal(sale.checks.find((x) => x.id === 'trade').status, 'ok');

  engine.closeTrade(t.id, { price: 139.2, shares: 4 });
  assert.equal(engine.trades[0].status, 'open');
  near(engine.snapshot().trades.list[0].left, 8);
  engine.closeTrade(t.id, { price: 139.5, note: 'Stop früh nachgezogen' });
  v = engine.snapshot().trades;
  assert.equal(v.list[0].status, 'closed');
  assert.equal(v.list[0].out.kind, 'stop');
  assert.equal(v.stats.count, 1);
  const end = engine.journal.at(-1);
  assert.equal(end.template, 'trade-end');
  assert.equal(end.kind, 'decision'); // a review would switch off the reminder after quarterly results
  assert.match(end.title, /Trade beendet: ±0 R/);
  assert.match(end.text, /Gelernt: Stop früh nachgezogen/);
  engine.reopenTrade(t.id);
  assert.equal(engine.snapshot().trades.list[0].status, 'open');
  engine.deleteTrade(t.id);
  assert.deepEqual(engine.snapshot().trades, { list: [], stats: null });
});

test('engine: a stop is also reached before the opening', async () => {
  const { engine, notes } = await makeEngine();
  const q = engine.quotes.NVDA;
  await engine.saveTrade({ key: NVDA, entry: 148, stop: 137, target: 175, shares: 5, trigger: 'x' });
  q.time = Date.now() - 12 * 3600e3;
  q.ext = { price: 136 * 1.165, time: Date.now() };
  const v = engine.snapshot().trades.list[0];
  near(v.now.price, 136, 1e-6);
  assert.match(v.now.early, /^(vor|nach)börslich$/);
  engine.checkTrades();
  assert.match(notes[0][1], /^Kurs (vor|nach)börslich 136,00 €, dein Stop 137,00 €/);
});

test('engine: plans the price has overtaken, and levels that make no sense now', async () => {
  const { engine, notes } = await makeEngine();
  const q = engine.quotes.NVDA, set = (eur) => { q.price = eur * 1.165; };
  const up = await engine.saveTrade({ key: NVDA, entry: 155, stop: 145, target: 175, shares: 5, waiting: true, trigger: 'Ausbruch' });
  assert.equal(up.dir, 'up');
  set(144);
  engine.checkTrades();
  assert.match(notes[0][0], /passt nicht mehr/);
  assert.match(notes[0][1], /vor deinem Einstieg unter den Stop/);
  set(156);
  engine.checkTrades(); // no "entry reached" for a plan that is out of date
  assert.equal(notes.length, 1);
  // changing it starts over
  await engine.saveTrade({ id: up.id, entry: 158, stop: 148, target: 180, shares: 5, waiting: true });
  assert.equal(engine.trades.length, 1);
  assert.equal(engine.trades[0].trigger, 'Ausbruch');
  set(158.5);
  engine.checkTrades();
  assert.match(notes[1][0], /Einstieg erreicht/);
  await assert.rejects(engine.saveTrade({ key: NVDA, entry: 170, stop: 160, target: 190, shares: 5 }), /schon unter deinem Stop/);
  await assert.rejects(engine.saveTrade({ key: NVDA, entry: 140, stop: 130, target: 150, shares: 5 }), /schon über deinem Ziel/);
  await assert.rejects(engine.saveTrade({ key: NVDA, entry: 140, stop: 130, target: 170 }), /Stückzahl/);
  await assert.rejects(engine.saveTrade({ key: NVDA, entry: 140, stop: 150, target: 170, shares: 1 }), /Stop muss unter/);
  // messages can be switched off
  engine.setSettings({ notifications: { trades: false } });
  await engine.saveTrade({ key: NVDA, entry: 158, stop: 150, target: 180, shares: 5, trigger: 'x' });
  set(149);
  engine.checkTrades();
  assert.equal(notes.length, 2);
});

test('engine: a level that was touched while the app was closed', async () => {
  const { engine, notes } = await makeEngine();
  const t = await engine.saveTrade({ key: NVDA, entry: 148, stop: 137, target: 175, shares: 5, trigger: 'x' });
  const k = 1 / 1.165, at = (d) => Date.parse(day(Date.now() - d * DAY) + 'T00:00:00Z');
  engine.trades[0].day = day(Date.now() - 6 * DAY);
  // bars: [t, open, high, low, close]; the low of three days ago went under the stop, then it recovered
  const bars = [[6, 150, 130], [5, 151, 144], [3, 149, 135.5], [2, 151, 143], [0, 150, 120]].map(([d, hi, lo]) => [at(d), 148 / k, hi / k, lo / k, 148 / k, 1]);
  engine.candles = async () => ({ bars, picture: null });
  await engine.reviewTrades();
  assert.equal(notes.length, 1);
  assert.match(notes[0][0], /Stop war erreicht/);
  assert.match(notes[0][1], /135,50 €/);
  const v = engine.snapshot().trades.list[0];
  assert.equal(v.hitDay, day(Date.now() - 3 * DAY));
  assert.ok(v.told.missed && !v.told.stop);
  await engine.reviewTrades(); // once a day
  assert.equal(notes.length, 1);
  const sale = await engine.decisionCheck({ key: NVDA, side: 'sell', reason: 'cash' });
  assert.match(sale.checks.find((x) => x.id === 'trade').title, /war schon erreicht/);
  // falling under it again is still reported
  engine.quotes.NVDA.price = 136 * 1.165;
  engine.checkTrades();
  assert.match(notes[1][0], /^Stop erreicht/);
  // the day of the last check is not skipped the next time
  engine.trades[0].askedOn = '2000-01-01';
  assert.equal(engine.trades[0].checked, day(Date.now() - 2 * DAY));
  assert.equal(t.id, engine.trades[0].id);
});

test('engine: bookings from the import are offered, never taken over silently', async () => {
  const { engine } = await makeEngine();
  const t = await engine.saveTrade({ key: NVDA, entry: 140, stop: 130, target: 165, shares: 10, waiting: true, trigger: 'x' });
  engine.trades[0].day = '2026-03-05';
  const tx = (type, d, shares, price) => engine.addTransaction({ type, date: `${d}T10:00:00Z`, isin: NVDA, name: 'NVIDIA', assetClass: 'STOCK', shares, price, currency: 'EUR' });
  tx('BUY', '2026-03-09', 11, 139.9);
  let o = engine.snapshot().trades.list[0].offer;
  assert.deepEqual([o.kind, o.shares, o.price], ['buy', 11, 139.9]);
  assert.equal(engine.trades[0].status, 'planned');
  engine.tradeBooking(t.id, o.id, true);
  assert.deepEqual([engine.trades[0].status, engine.trades[0].fill, engine.trades[0].shares, engine.trades[0].day], ['open', 139.9, 11, '2026-03-09']);
  tx('SELL', '2026-03-20', 5, 150);
  o = engine.snapshot().trades.list[0].offer;
  assert.equal(o.kind, 'sell');
  engine.tradeBooking(t.id, o.id, false);
  assert.equal(engine.snapshot().trades.list[0].offer, null);
  tx('SELL', '2026-03-25', 11, 164.5);
  o = engine.snapshot().trades.list[0].offer;
  assert.throws(() => engine.tradeBooking(t.id, 'other', true), /passt nicht mehr/);
  engine.tradeBooking(t.id, o.id, true);
  const v = engine.snapshot().trades.list[0];
  assert.equal(v.status, 'closed');
  assert.equal(v.out.kind, 'target');
  assert.equal(v.out.end, '2026-03-25');
});

test('engine: trades of a watched value, in a copy, after a restart', async () => {
  const { engine, notes } = await makeEngine();
  await engine.watchAdd({ symbol: 'SAP.DE', name: 'SAP', reason: 'Idee' });
  const w = engine.watchlist.at(-1), d = await engine.tradeDraft({ watchId: w.id, fresh: true });
  assert.equal(d.key, null);
  assert.equal(d.name, 'SAP');
  const t = await engine.saveTrade({ watchId: w.id, entry: d.plan.entry, stop: d.plan.stop, target: d.plan.target, shares: 3, trigger: 'x' });
  assert.equal(engine.journal.at(-1).key, 'W:SAP.DE');
  // removed from the watchlist: the price is still needed
  engine.watchRemove(w.id);
  assert.ok(engine.neededSymbols().includes('SAP.DE'));
  engine.quotes['SAP.DE'].price = t.stop - 1;
  engine.checkTrades();
  assert.deepEqual(notes.at(-1)[2], { view: 'company', key: 'W:SAP.DE/chart' });

  const again = new Engine({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'dw-t-'))), services: fake });
  const j = JSON.parse(engine.backup());
  j.trades.push({ id: 'broken', symbol: 'X', status: 'open' }, null, 'x', { id: 'odd', symbol: 'NVDA', status: 'closed', entry: 100, stop: 90, target: 120, shares: 2 });
  again.restore(JSON.stringify(j));
  assert.deepEqual(again.trades.map((x) => [x.symbol, x.status]), [['SAP.DE', 'open'], ['NVDA', 'open']]); // finished without a sale is not finished
  assert.equal(again.snapshot().trades.list.length, 2);
  assert.equal(again.trades[0].stop0, t.stop);
  delete j.trades; // a copy from an older version
  again.restore(JSON.stringify(j));
  assert.deepEqual(again.trades, []);

  engine.store.flushAll();
  const next = new Engine({ store: new Store(engine.store.dir), services: fake });
  assert.equal(next.trades.length, 1);
  assert.equal(next.snapshot().trades.list[0].id, t.id);
  next.resetAll();
  assert.deepEqual(next.trades, []);
  assert.equal(C.SELL_REASONS.stop, 'Mein Stop ist erreicht (Swing-Trade)');
});
