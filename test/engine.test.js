'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store } = require('../src/main/store');
const { Engine } = require('../src/main/engine');
const fake = require('../src/demo/fake-services');

function makeEngine() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-'));
  const notes = [];
  const engine = new Engine({ store: new Store(dir), services: fake, notify: (t, b) => notes.push([t, b]) });
  return { engine, dir, notes };
}

test('engine: import, symbols, quotes, snapshot', async () => {
  const { engine } = makeEngine();
  const log = engine.importText('sample.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  assert.equal(log.format, 'Trade Republic');
  assert.equal(log.added, 22);
  await engine.resolveSymbols();
  await engine.refreshQuotes();
  const s = engine.snapshot();
  assert.equal(s.positions.length, 6);
  const nvda = s.positions.find((p) => p.key === 'US67066G1040');
  assert.equal(nvda.symbol, 'NVDA');
  assert.ok(nvda.priced);
  // USD price converted to EUR
  assert.ok(Math.abs(nvda.price - 172.4 / 1.165) < 0.01);
  assert.ok(Math.abs(s.positions.reduce((a, p) => a + p.weight, 0) - 100) < 1e-6);
  assert.ok(s.totals.value > 0);
  assert.equal(s.positions.find((p) => p.key === 'BTC').symbol, 'BTC-EUR');
  assert.ok(s.allocation.byClass.length >= 3);
  // re-import is idempotent
  const again = engine.importText('sample.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  assert.equal(again.added, 0);
});

test('engine: radar is deterministic and cached', async () => {
  const { engine, notes } = makeEngine();
  engine.importText('s.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  await engine.resolveSymbols();
  await engine.runRadar();
  const a = engine.snapshot().radar.items.map((i) => [i.key, i.status]);
  await engine.runRadar();
  const b = engine.snapshot().radar.items.map((i) => [i.key, i.status]);
  assert.deepEqual(a, b);
  const goog = engine.snapshot().radar.items.find((i) => i.key === 'US02079K3059');
  assert.equal(goog.status, 'betroffen'); // "Zerschlagung" headline in the demo data
  const shl = engine.snapshot().radar.items.find((i) => i.key === 'DE000SHL1006');
  assert.equal(shl.status, 'beobachten'); // a sale that is only speculation
  assert.match(engine.status.radar.msg, /unverändert/);
  assert.ok(notes.some(([t]) => /Radar/.test(t)));
});

test('engine: calendar, charts, alerts, backup', async () => {
  const { engine, notes } = makeEngine();
  engine.importText('s.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  await engine.resolveSymbols();
  await engine.refreshQuotes();
  await engine.runCalendar();
  const s = engine.snapshot();
  assert.ok(s.calendar.events.some((e) => e.kind === 'earnings'));
  assert.ok(s.calendar.events.some((e) => e.kind === 'macro' && e.importance === 3));
  assert.match(engine.calendarIcs(), /BEGIN:VEVENT/);

  const d1 = await engine.chart({ key: 'portfolio', range: '1D' });
  // the day runs from midnight to midnight, the line ends now and matches the "Heute" figure
  const mid = new Date().setHours(0, 0, 0, 0);
  assert.equal(d1.from, mid);
  assert.equal(d1.points[0].t, mid);
  assert.ok(d1.to > Date.now() && d1.points.at(-1).t <= Date.now());
  const t1 = engine.snapshot().totals;
  assert.ok(Math.abs(d1.points.at(-1).v - t1.value) < 1e-6);
  assert.ok(Math.abs(d1.points.at(-1).v - d1.baseline - t1.dayAbs) < 1e-6);
  const y1 = await engine.chart({ key: 'portfolio', range: '1Y' });
  assert.equal(y1.kind, 'history');
  assert.ok(y1.points.length > 100);
  assert.ok(y1.points.some((p) => p.b !== undefined));
  const one = await engine.chart({ key: 'US67066G1040', range: 'MAX' });
  assert.ok(one.markers.length >= 2);
  // benchmark comparison per position after history is loaded
  assert.ok(engine.snapshot().totals.benchCovered > 0);

  engine.saveAlert({ key: 'US67066G1040', kind: 'above', value: 1 });
  engine.checkAlerts();
  assert.ok(notes.some(([t]) => t === 'Kursalarm'));
  assert.equal(engine.alerts[0].active, false);

  engine.saveThesis('US67066G1040', { thesis: 'KI-Rechenzentren', kill: ['Marge < 60 %', ''], conviction: 9 });
  assert.deepEqual(engine.theses.US67066G1040.kill, ['Marge < 60 %']);
  assert.equal(engine.theses.US67066G1040.conviction, 5);

  const backup = engine.backup();
  const { engine: e2 } = makeEngine();
  const r = e2.restore(backup);
  assert.equal(r.transactions, 22);
  assert.equal(e2.theses.US67066G1040.thesis, 'KI-Rechenzentren');
  assert.match(engine.positionsCsv(), /NVIDIA/);
  assert.throws(() => e2.restore('{"app":"x"}'), /keine Depotwatch-Sicherung/);
});

test('engine: watchlist and manual transactions', async () => {
  const { engine } = makeEngine();
  const w = await engine.watchAdd({ symbol: 'asml.as', reason: 'Monopol bei EUV' });
  assert.equal(w.symbol, 'ASML.AS');
  assert.ok(w.priceAtAdd > 0);
  const tx = engine.addTransaction({ date: '2026-01-05', type: 'BUY', key: 'US0378331005', isin: 'US0378331005', name: 'Apple', assetClass: 'STOCK', shares: 2, price: 200, fee: 1 });
  assert.ok(tx.id.startsWith('m-'));
  assert.equal(engine.snapshot().positions.length, 1);
  engine.deleteTransaction(tx.id);
  assert.equal(engine.snapshot().positions.length, 0);
});

// ---------------------------------------------------------------- 1.1

async function loaded() {
  const ctx = makeEngine();
  ctx.engine.importText('s.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  await ctx.engine.resolveSymbols();
  await ctx.engine.refreshQuotes();
  return ctx;
}

test('engine: longer periods for the overview and the menu bar', async () => {
  const { engine } = await loaded();
  assert.equal(engine.snapshot().totals.periods, null, 'unknown until the history is loaded');
  await engine.portfolioHistory();
  const p = engine.snapshot().totals.periods;
  for (const k of ['week', 'month', 'ytd']) assert.ok(Number.isFinite(p[k].pct) && Number.isFinite(p[k].abs), k);
  // the menu bar reads the same numbers (quiet mode)
  const { TrayController } = require('../src/main/tray');
  const snap = engine.snapshot();
  assert.equal(TrayController.periodTotals(snap, 'week').pct, p.week.pct);
  assert.equal(TrayController.periodTotals(snap, 'since').abs, snap.totals.unreal);
});

test('engine: earnings stay in the calendar next to many macro events', async () => {
  const { engine } = await loaded();
  await engine.refreshEarnings({ force: true });
  const day0 = Date.now() + 864e5;
  engine.calendar.events = Array.from({ length: 700 }, (_, i) => ({ id: 'm' + i, kind: 'macro', ts: day0 + i * 3600e3, day: new Date(day0 + i * 3600e3).toISOString().slice(0, 10), title: 'Termin ' + i, importance: 1, region: 'USA' }));
  const ev = engine.snapshot().calendar.events;
  const earn = ev.filter((e) => e.kind === 'earnings');
  assert.ok(earn.length >= 4, `earnings events: ${earn.length}`);
  assert.ok(earn.some((e) => e.title === 'Quartalszahlen NVIDIA'));
  assert.equal(ev.filter((e) => e.kind !== 'earnings').length, 600, 'macro events are capped');
  const info = engine.snapshot().positions.find((p) => p.symbol === 'ALV.DE').earnings;
  assert.ok(info.reviewDue, 'Allianz reported three days ago in the demo data');
});

test('engine: risk classes, manual override, savings plan', async () => {
  const { engine } = await loaded();
  await engine.computeRisk({ force: true });
  assert.equal(engine.classOf('IE00B4L5Y983'), 1, 'world ETF');
  assert.equal(engine.classOf('BTC'), 5, 'crypto');
  assert.ok(engine.classOf('US67066G1040') >= 3, 'NVIDIA swings a lot');
  engine.setRiskClass('DE0008404005', 3);
  assert.equal(engine.classOf('DE0008404005'), 3);
  assert.equal(engine.riskInfo('DE0008404005').manual, true);
  engine.setRiskClass('DE0008404005', null);
  assert.equal(engine.riskInfo('DE0008404005').manual, false);

  engine.setSettings({ targets: { byClass: { 1: 40, 2: 25, 3: 20, 4: 10, 5: 5 } }, rules: { minOrder: 50 } });
  const d = engine.distributeSavings(500);
  assert.equal(d.lines.reduce((a, l) => a + l.amount, 0), 500);
  const s = engine.snapshot();
  assert.equal(s.allocation.byRisk.length, 5);
  assert.ok(Math.abs(s.allocation.byRisk.reduce((a, c) => a + c.pct, 0) - 100) < 1e-6);
});

test('engine: decision check honours the single-security limit, not for funds', async () => {
  const { engine } = await loaded();
  engine.setSettings({ concentrationLimit: 20 });
  const etf = await engine.decisionCheck({ key: 'IE00B4L5Y983', side: 'buy', amount: 1000 });
  assert.ok(!etf.checks.some((c) => c.id === 'weight'), 'a broad ETF has no single-security limit');
  assert.ok(!engine.snapshot().positions.find((p) => p.key === 'IE00B4L5Y983').overLimit);
  const stock = await engine.decisionCheck({ key: 'US02079K3059', side: 'buy', amount: 5000 });
  assert.equal(stock.checks.find((c) => c.id === 'weight').status, 'stop');
  assert.ok(stock.facts.maxAmount > 0);
  const sell = await engine.decisionCheck({ key: 'US67066G1040', side: 'sell', reason: 'kill' });
  assert.ok(Number.isFinite(sell.facts.gain));
  const entry = engine.saveDecision({ side: 'sell', key: 'US67066G1040', name: 'NVIDIA', checks: sell.checks, note: 'Kill-Kriterium' });
  assert.ok(entry);
  assert.ok(engine.journal.some((j) => j.template === 'check-sell'));
});

test('engine: tranche plan for a watchlist idea', async () => {
  const { engine, notes } = await loaded();
  await engine.watchAdd({ symbol: 'MSFT', name: 'Microsoft', reason: 'Test', decision: 'beobachten' });
  const plan = await engine.savePlan({ symbol: 'MSFT', budget: 1500, count: 3, mode: 'price', stepPct: 6 });
  assert.equal(plan.tranches.length, 3);
  assert.equal(plan.tranches[0].level, 498, 'starts at the current price');
  const view = engine.plansView().find((p) => p.id === plan.id);
  assert.equal(view.doneCount, 0);
  assert.equal(view.status.reached, true);
  engine.checkPlans();
  assert.ok(notes.some(([t]) => /Tranche/.test(t)), 'a reached tranche is reported once');
  const n = notes.length;
  engine.checkPlans();
  assert.equal(notes.length, n);
  await assert.rejects(engine.savePlan({ symbol: 'MSFT', budget: 0 }), /Budget/);
  engine.deletePlan(plan.id);
  assert.equal(engine.plansView().length, 0);
});

test('engine: monthly returns leave new money out', async () => {
  const { engine } = await loaded();
  const r = await engine.monthlyReturns();
  assert.ok(r.months.length >= 6);
  const h = await engine.portfolioHistory();
  const first = h.points.find((p) => p.value > 0);
  const last = h.points[h.points.length - 1];
  const flows = h.points.filter((p) => p.day > first.day).reduce((a, p) => a + (p.flow || 0), 0);
  // the monthly gains add up to the total gain without deposits
  const sum = r.months.reduce((a, m) => a + m.gain, 0);
  assert.ok(Math.abs(sum - (last.value - first.value - flows)) < 0.01, `${sum}`);
  const compound = r.months.reduce((a, m) => a * (1 + m.pct / 100), 1) - 1;
  assert.ok(Math.abs(compound - ((1 + last.twr) / (1 + first.twr) - 1)) < 1e-9);
  assert.ok(r.months.every((m) => Math.abs(m.pct) < 60), 'no month jumps because of a deposit');
});

test('engine: chart events, trade markers and comparison lines', async () => {
  const { engine } = await loaded();
  const c = await engine.portfolioChart('MAX');
  assert.ok(c.trades.length >= 5);
  assert.ok(c.trades.some((t) => t.kind === 'new'));
  assert.ok(c.compare.some((x) => x.key === 'US67066G1040' && x.open));
  const ev = await engine.chartEvents({ range: 'MAX' });
  assert.ok(ev.phases.length <= 6 && ev.events.length <= 4);
  for (const e of [...ev.phases, ...ev.events]) {
    assert.ok(e.title);
    assert.ok(e.contrib.length <= 4 && Number.isFinite(e.ret) && Number.isFinite(e.gain));
  }
  for (const [i, x] of ev.phases.entries()) {
    assert.ok(x.from < x.to && x.reason);
    assert.ok(!i || ev.phases[i - 1].to <= x.from, 'phases do not overlap');
  }
  assert.ok(ev.events.every((e) => e.causes.length || Math.abs(e.contrib[0].ret) >= 0.08), 'only days with a reason');
  const text = JSON.stringify(ev);
  assert.ok(!/Großbritannien|BoE/.test(text), 'British data is no cause');

  // sold in August 2025: the line covers the whole period, marked where it was held
  const chart = await engine.chart({ key: 'portfolio', range: 'MAX' });
  const ov = await engine.chartOverlay({ key: 'DE0007164600', range: 'MAX' });
  assert.equal(ov.points[0].v, 0);
  assert.ok(ov.points.length >= chart.points.length - 5);
  assert.ok(ov.points[ov.points.length - 1].t >= chart.points[chart.points.length - 1].t - 864e5, 'goes on after the sale');
  assert.equal(ov.held.length, 1);
  assert.equal(new Date(ov.held[0].to).toISOString().slice(0, 10), '2025-08-12');
  const held = ov.points.filter((x) => x.h);
  assert.ok(held.length > 20);
  assert.ok(held.every((x) => x.t <= Date.parse('2025-08-13T00:00:00Z')));
  const later = await engine.chartOverlay({ key: 'DE0007164600', range: '1M' });
  assert.ok(later.points.length > 10 && later.points.every((x) => x.h === 0), 'also in a period without any holding');
  const inst = await engine.chartEvents({ key: 'US67066G1040', range: '1Y' });
  assert.ok(Array.isArray(inst.events) && Array.isArray(inst.phases));
  const old = await engine.eventHeadlines({ from: '2026-02-27', to: '2026-03-30' });
  assert.ok(old.headlines.length);
  const news = await engine.eventHeadlines({ day: '2026-06-01', keys: ['US67066G1040'] });
  assert.ok(Array.isArray(news.headlines));
});

test('engine: return and comparison lines in the day and week chart', async () => {
  const { engine } = await loaded();
  await engine.refreshQuotes();
  engine.watchlist = [{ id: 'w', symbol: 'MSFT', name: 'Microsoft' }];
  for (const range of ['1D', '1W']) {
    const c = await engine.chart({ key: 'portfolio', range });
    assert.ok(c.points.length > 2, range);
    assert.ok(Math.abs(c.points[0].r) < 0.05);
    assert.ok(c.points.every((p) => Number.isFinite(p.r) && Number.isFinite(p.b)), range + ' has return and index');
    assert.ok(c.benchName && c.compare.some((x) => x.watch && x.name === 'Microsoft'));
    for (const key of ['US67066G1040', 'DE0007164600', 'watch:MSFT']) {
      const ov = await engine.chartOverlay({ key, range });
      assert.ok(ov.points.length > 2, `${range} ${key}`);
      assert.ok(ov.points.every((p) => Number.isFinite(p.v)));
      assert.equal(ov.watch, key.startsWith('watch:'));
      assert.equal(ov.points[0].h, key === 'US67066G1040' ? 1 : key.startsWith('watch:') ? undefined : 0);
    }
  }
  const w = await engine.chart({ key: 'portfolio', range: '1W' });
  const v = engine.snapshot().totals.value;
  assert.ok(Math.abs(w.points[w.points.length - 1].v / v - 1) < 0.002, 'the week chart ends at the value of the depot');
});

test('engine: charts only show the chosen account', async () => {
  const { engine } = await loaded();
  engine.importText('other.csv', 'datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,transaction_id\n"2025-06-02T10:00:00.000Z","2025-06-02","ZWEITDEPOT","TRADING","BUY","STOCK","Apple","US0378331005","10","180","-1800","-1","","EUR","x-1"\n');
  await engine.resolveSymbols();
  await engine.refreshQuotes();
  const all = await engine.chart({ key: 'portfolio', range: 'MAX' });
  assert.ok(all.compare.some((x) => x.key === 'US0378331005'));
  engine.setSettings({ account: 'ZWEITDEPOT' });
  const one = await engine.chart({ key: 'portfolio', range: 'MAX' });
  assert.deepEqual(one.compare.filter((x) => !x.watch).map((x) => x.key), ['US0378331005']);
  assert.equal(one.trades.length, 1);
  assert.ok(one.points[0].t > all.points[0].t, 'begins with the first purchase of this account');
});

test('engine: the index fund is not compared with itself', async () => {
  const { engine } = await loaded();
  await engine.portfolioHistory();
  // listed on another exchange than the index in the settings: still the same fund
  engine.instruments.IE00B4L5Y983.symbol = 'IWDA.AS';
  await engine.refreshQuotes();
  const s = engine.snapshot();
  const world = s.positions.find((p) => p.key === 'IE00B4L5Y983');
  assert.ok(world.isBenchmark);
  assert.equal(world.bench, null);
  assert.ok(s.positions.find((p) => p.key === 'US67066G1040').bench);
});

test('engine: logos are found without manual work, a typed domain stays', async () => {
  const { engine } = await loaded();
  engine.instruments.X1 = { key: 'X1', isin: '', name: 'Unbekannt AG', assetClass: 'STOCK', symbol: 'UNKN.DE' };
  engine.svc.yahoo.profile = async () => ({ website: 'https://www.unbekannt-ag.de/de', family: '', longName: '' });
  engine.svc.logos.logo = async (d) => 'data:image/png;base64,' + d;
  await engine.autoDomains();
  assert.equal(engine.instruments.X1.domain, 'unbekannt-ag.de');
  assert.equal(engine.instruments.US67066G1040.domain, 'nvidia.com');
  await engine.setInstrument('US67066G1040', { domain: 'example.com' });
  assert.equal(engine.instruments.US67066G1040.domainSource, 'manual');
  await engine.autoDomains();
  assert.equal(engine.instruments.US67066G1040.domain, 'example.com');
});

test('engine: one bad Claude answer does not stop the radar for the whole depot', async () => {
  const { engine } = makeEngine();
  engine.importText('s.csv', fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8'));
  await engine.resolveSymbols();
  engine.secrets.getApiKey = () => 'sk-test';
  // many headlines per position, so the work is split into several Claude requests
  engine.svc = { ...engine.svc, news: { headlines: async (name) => Array.from({ length: 12 }, (_, i) => ({ title: `${name}: Meldung ${i}`, link: '', date: '2026-12-20' })) } };
  let calls = 0;
  engine.svc.claude = {
    completeJson: async ({ prompt }) => {
      calls++;
      const ids = [...prompt.matchAll(/\[(A\d+)\]/g)].map((m) => m[1]);
      if (calls === 2) throw new Error("Antwort von Claude war kein gültiges JSON (Expected ',' or ']' after array element)");
      return { tags: ids.map((id) => ({ id, typ: 'kurs', bezug: 'direkt', faktisch: true, gewicht: 'normal' })) };
    },
  };
  await engine.runRadar();
  const s = engine.snapshot();
  assert.ok(calls >= 3, 'work is split into several requests');
  assert.equal(s.radar.items.length, 6);
  assert.ok(s.radar.items.every((i) => i.status !== 'offen'), 'every position is checked');
  assert.doesNotMatch(engine.status.radar.msg, /fehlgeschlagen/);
  assert.match(engine.status.radar.msg, /Schlüsselwort-Regeln/);
  const byKeywords = Object.values(engine.radar.tags).filter((t) => t.by === 'keywords').length;
  assert.ok(byKeywords > 0 && byKeywords <= 25);
  // the next run retries only what Claude could not place
  calls = 0;
  await engine.runRadar();
  assert.equal(Object.values(engine.radar.tags).filter((t) => t.by === 'keywords').length, 0);
  assert.equal(engine.status.radar.msg, '');
});

test('engine: suggestions while typing, figures next to the thesis, digest of the results', async () => {
  const { engine } = await loaded();
  const local = await engine.suggestSecurities('nvid', { online: false });
  assert.equal(local[0].source, 'Im Depot');
  assert.equal(local[0].wkn, '918422');
  const sap = await engine.suggestSecurities('SAP');
  assert.ok(sap.some((x) => x.isin === 'DE0007164600'));
  const q = await engine.quickQuote({ symbol: 'NVDA' });
  assert.ok(q.price > 0 && q.priceBase > 0 && q.currency === 'USD');
  const f = await engine.fundamentals('US67066G1040');
  assert.equal(f.data.industry, 'Semiconductors');
  assert.ok(f.peers.n >= 10);
  assert.ok(f.rows.some((r) => r.id === 'grossMargin' && Number.isFinite(r.peer)));
  assert.match(f.block, /^Ausgangslage NVIDIA/);
  assert.ok((await engine.fundamentals('IE00B4L5Y983')).unsupported, 'no company figures for an ETF');
  await engine.refreshEarnings({ force: true });
  const d = await engine.earningsDigest('US67066G1040');
  assert.ok(d.points.length >= 3);
  assert.match(d.text, /^Quartalszahlen NVIDIA/);
  await engine.saveThesis('US67066G1040', { thesis: 'x', baseline: { day: '2026-12-21', m: f.data.m } });
  assert.ok(Number.isFinite(engine.theses.US67066G1040.baseline.m.grossMargin));
  await engine.saveThesis('US67066G1040', { thesis: 'y' });
  assert.ok(engine.theses.US67066G1040.baseline, 'kept when not sent again');
  const ranked = engine.rankedEvents();
  assert.ok(ranked.filter((e) => e.kind === 'earnings' && !e.watch).every((e) => e.importance === (e.weight >= 5 ? 3 : 2)));
  assert.match(engine.eventIcs(ranked[0].id).ics, /BEGIN:VEVENT/);
});

test('engine: own providers first, limits respected, then the free sources', async () => {
  const { engine } = await loaded();
  const keys = {};
  engine.secrets = { getApiKey: () => null, getKey: (id) => keys[id] || null, setKey: async (id, k) => { keys[id] = k; return { persisted: true }; }, clearKey: (id) => { delete keys[id]; } };
  await engine.setProviderKey('fmp', 'test-key-123');
  let f = await engine.fundamentals('US67066G1040', { force: true });
  assert.equal(f.data.sources[0], 'Financial Modeling Prep');
  assert.equal(f.data.from.grossMargin, 'Financial Modeling Prep');
  assert.ok(f.data.sources.includes('TradingView'), 'the industry comparison still comes from TradingView');
  assert.ok(Number.isFinite(f.peers?.n));
  const used = engine.dataSourcesInfo().providers.find((p) => p.id === 'fmp').used;
  assert.equal(used, 5);
  // limit almost used up: the provider is skipped and named
  engine.setProviderConfig('fmp', { perDay: used + 2 });
  f = await engine.fundamentals('US02079K3059', { force: true });
  assert.ok(!f.data.sources.includes('Financial Modeling Prep'));
  assert.match(f.notes.join(' '), /Financial Modeling Prep: Tageslimit erreicht/);
  // a provider that answers "limit reached" is paused until midnight (UTC)
  engine.setProviderConfig('fmp', { perDay: 250 });
  const orig = engine.svc.providerHttp;
  engine.svc = { ...engine.svc, providerHttp: async () => ({ status: 200, ok: true, data: JSON.stringify({ 'Error Message': 'Limit Reach . Please upgrade your plan' }), headers: { get: () => null } }) };
  f = await engine.fundamentals('DE0007164600', { force: true });
  assert.ok(engine.dataSourcesInfo().providers.find((p) => p.id === 'fmp').until > Date.now());
  engine.svc = { ...engine.svc, providerHttp: orig };
  // a wrong key is reported by the test
  await engine.setProviderKey('finnhub', 'falsch-key-1');
  await assert.rejects(() => engine.testProvider('finnhub'), /abgelehnt/);
  assert.match((await engine.testProvider('fmp').catch((e) => ({ text: e.message }))).text, /Verbunden|Limit/);
});

test('engine: kill criteria are checked automatically after saving the thesis', async () => {
  const { engine, notes } = await loaded();
  engine.saveThesis('US67066G1040', { thesis: 'x', kill: ['Bruttomarge fällt unter 75 %', 'Großkunden wechseln'] });
  await new Promise((r) => setTimeout(r, 120));
  await engine._killRun;
  const res = engine.theses.US67066G1040.autoKill.results;
  assert.equal(res['Bruttomarge fällt unter 75 %'].status, 'verletzt');
  assert.equal(res['Großkunden wechseln'], undefined, 'not measurable: left to the review');
  assert.ok(notes.some(([t]) => /Kill-Kriterium eingetreten/.test(t)));
  engine.saveThesis('US67066G1040', { thesis: 'x', kill: ['Bruttomarge fällt unter 75 %', 'Großkunden wechseln'] });
  assert.ok(engine.theses.US67066G1040.autoKill, 'kept when the thesis is saved again');
});

test('engine: update notice and contributions', async () => {
  const { engine, notes } = await loaded();
  engine.svc = { ...engine.svc, updates: { latestRelease: async () => ({ tag: 'v99.0.0', url: 'https://github.com/Ton107/depotwatch/releases/tag/v99.0.0', notes: '## Neu\n- etwas', assets: [{ name: 'Depotwatch-99.0.0-mac-arm64.dmg', url: 'https://github.com/Ton107/depotwatch/releases/download/v99.0.0/Depotwatch-99.0.0-mac-arm64.dmg' }] }) } };
  const u = await engine.checkUpdate({ force: true, platform: 'darwin', arch: 'arm64' });
  assert.equal(u.available, true);
  assert.equal(u.asset.name, 'Depotwatch-99.0.0-mac-arm64.dmg');
  assert.ok(notes.some(([t]) => /Neue Version/.test(t)));
  await engine.skipUpdate('99.0.0');
  assert.equal(engine.updateInfo().skipped, '99.0.0');
  const c = await engine.contributions('MAX');
  assert.ok(c.rows.length >= 4);
  assert.ok(Math.abs(c.rows.reduce((a, r) => a + r.pp, 0) - c.totalPct) < 1e-6);
});

test('engine: long charts, contributions and the index comparison end with the current price', async () => {
  const { engine } = await loaded();
  await engine.chart({ key: 'portfolio', range: '1M' }); // closes are fetched and kept for the day
  // later the same day: every price is 5 % higher
  const up = {};
  for (const [s, q] of Object.entries(engine.quotes)) if (!/=X$/.test(s)) up[s] = q.price * 1.05;
  const orig = engine.svc.yahoo.chart;
  engine.svc = { ...engine.svc, yahoo: { ...engine.svc.yahoo, chart: async (s, r, i) => { const q = await orig(s, r, i); return up[s] ? { ...q, price: up[s], time: Date.now() } : { ...q, time: Date.now() }; } } };
  await new Promise((r) => setTimeout(r, 5));
  await engine.refreshQuotes();
  const t = engine.snapshot().totals;
  for (const range of ['1M', 'YTD', 'MAX']) {
    const c = await engine.chart({ key: 'portfolio', range });
    assert.ok(Math.abs(c.points.at(-1).v - t.value) < 0.01, `${range} ends at ${c.points.at(-1).v}, the depot is worth ${t.value}`);
  }
  const one = await engine.chart({ key: 'US67066G1040', range: '1M' });
  assert.equal(one.points.at(-1).v, up.NVDA);
  const bench = engine.benchmarkSeries();
  assert.ok(Math.abs(bench.at(-1)[1] - up[engine.settings.benchmark.symbol]) < 1e-6);
  const c = await engine.contributions('MAX');
  assert.ok(Math.abs(c.rows.filter((r) => r.open).length - engine.ledger.open.length) === 0);
});
