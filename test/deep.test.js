'use strict';
// The engine features of 1.8 from end to end with invented services: companies, extras, Claude
// jobs, journal, ideas, macro, live prices, limits of the plan, watched stocks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/main/store');
const { Engine } = require('../src/main/engine');
const fake = require('../src/demo/fake-services');
const { forget } = require('../src/services/eodhd');

const CSV = fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8');
const NVDA = 'US67066G1040';

async function make({ eodhd = 'demo-key-123456', claude = 'demo', services = {} } = {}) {
  forget(); // downloads are shared for five minutes, but not between tests
  const keys = eodhd ? { eodhd } : {}; const notes = []; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dw-'));
  const secrets = { claude, getApiKey: () => secrets.claude, getKey: (id) => keys[id] || null, available: () => false, async setKey(id, k) { keys[id] = k; return { persisted: false }; }, clearKey(id) { delete keys[id]; } };
  const engine = new Engine({ store: new Store(dir), services: { ...fake, ...services }, secrets, notify: (t, b, x) => notes.push([t, b, x]) });
  engine.importText('b.csv', CSV);
  await engine.resolveSymbols();
  await engine.refreshQuotes();
  return { engine, notes, dir, secrets };
}

test('company: position, watched stock and looked-up stock share one page', async () => {
  const { engine } = await make();
  const c = await engine.company(NVDA);
  assert.equal(c.error, undefined); assert.equal(c.held, true); assert.ok(c.years.length >= 8 && c.quarters.length >= 12);
  assert.ok(c.v.now.pe > 0 && c.check.total > 15 && c.sentences.length); assert.equal(JSON.stringify(c).includes('demo-key'), false);
  await engine.watchAdd({ symbol: 'ASML.AS', name: 'ASML Holding', reason: 'x' });
  const w = await engine.company('W:ASML.AS'); assert.equal(w.held, false); assert.ok(w.watchId && w.check.total > 15);
  assert.equal((await engine.company('W:NVDA')).id, NVDA, 'the symbol of a position leads to the position');
  const id = engine.companyLook({ symbol: 'kstn' }); assert.equal(id, 'W:KSTN');
  assert.equal((await engine.company(id)).name, 'Küstenland Logistik', 'name from the profile');
  assert.throws(() => engine.subject('W:../../etc'), /Unbekannt/);
  const t = await engine.companyTable(); assert.deepEqual(t.rows.filter((r) => !r.held).map((r) => r.symbol), ['ASML.AS']);
});

test('company: own assumptions are kept, a backup carries them, the watch note moves into the depot', async () => {
  const { engine } = await make();
  const set = { bear: { growth: 1, margin: 10, pe: 10, shares: 0 }, base: { growth: 5, margin: 20, pe: 15, shares: 0 }, bull: { growth: 9, margin: 25, pe: 20, shares: 0 } };
  const a = await engine.companyAssume(NVDA, { scenarios: set, dcf: { rate: 11 } });
  assert.equal(a.own.scenarios, true); assert.equal(a.own.dcf.rate, 11); assert.equal(a.scen.list[1].growth, 5);
  const back = await engine.companyAssume(NVDA, { scenarios: null, dcf: null }); assert.equal(back.own.scenarios, false); assert.equal(back.own.dcf, null);
  engine.setCriteria([{ figure: 'roic', op: '>=', value: 20 }]); assert.equal((await engine.company(NVDA)).criteria.total, 1);
  engine.setCriteria(null); assert.equal(engine.criteriaInfo().own, false);
  // notes made while a stock was only watched follow it after the purchase
  engine.theses['W:NVDA'] = { thesis: 'aus der Watchlist', kill: [] }; engine.notesOf('W:NVDA').questions = [{ at: 1, q: 'a', a: 'b' }]; delete engine.theses[NVDA];
  engine.adoptWatched();
  assert.equal(engine.theses[NVDA].thesis, 'aus der Watchlist'); assert.equal(engine.companyNotes().byId[NVDA].questions.length, 1); assert.equal(engine.theses['W:NVDA'], undefined);
});

test('company: extras of the plan, each on its own', async () => {
  const broken = async (url, o) => (/congressional/.test(url) ? { status: 403, headers: {}, data: JSON.stringify({ message: 'Only for paid plans' }) } : fake.providerHttp(url, o));
  const { engine } = await make({ services: { providerHttp: broken } });
  const x = await engine.companyExtras(NVDA);
  assert.ok(x.news.data.length && x.insiders.data.length && x.filings.data.length && x.segments.data.product.length && x.sentiment.data.length);
  assert.ok(x.congress.error, 'one area that is missing does not hold up the others');
  assert.equal(x.news.data[0].content, undefined, 'article texts are not stored');
  assert.equal(JSON.stringify(engine.store.get('cache-company', {})).includes('"content"'), false);
  const l = await engine.lookThrough(); assert.ok(l.sectors.length && l.regions.length && l.funds.length);
  const sum = l.sectors.reduce((a, s) => a + s.pct, 0); assert.ok(sum > 60 && sum <= 100.5, `sectors add up: ${sum}`);
});

test('company: works without any key, with the free sources', async () => {
  const { engine } = await make({ eodhd: '', claude: '' });
  const c = await engine.company(NVDA);
  assert.equal(c.hasEodhd, false); assert.ok(c.years?.length >= 8, c.error); assert.equal(c.sources.statements, 'SEC', 'US companies straight from the regulator');
  const de = await engine.company('DE000SHL1006'); assert.equal(de.sources.statements, 'Yahoo'); assert.equal(de.years.length, 4); assert.ok(de.notes.some((n) => /Nur 4 Geschäftsjahre/.test(n.text)), 'the page says that the history is short');
  assert.match((await engine.company('IE00B4L5Y983')).fund.error, /EODHD/);
  await assert.rejects(async () => engine.companyAnalyse(NVDA), /Claude-API-Key/); await assert.rejects(engine.ideasSearch({}), /EODHD-Key/);
  assert.ok((await engine.macro()).tiles.length >= 4);
});

test('Claude: analysis with checked figures, never amounts or share counts of the depot', async () => {
  const prompts = [];
  const claude = { ...fake.claude, stream: async (o) => { prompts.push(o.prompt); return fake.claude.stream(o); } };
  const { engine } = await make({ services: { claude } });
  const pos = engine.snapshot().positions.find((p) => p.key === NVDA);
  engine.setThesis?.(NVDA, { thesis: 'Rechenzentren', kill: ['Bruttomarge unter 60 %'] });
  const a = await engine.companyAnalyse(NVDA, { depth: 'schnell' });
  assert.ok(a.answer.kurzfazit && a.figures.m.pe > 0); assert.equal(a.audit.open, 0, 'the example answer only uses figures of the sheet'); assert.equal(a.depth, 'schnell');
  await engine.companyAsk(NVDA, 'Trägt das Wachstum?'); await engine.depotCheck(); await engine.companyCompare([NVDA, 'W:MSFT']); await engine.journalWrite(NVDA, { note: 'geduldig bleiben' }); await engine.macroBrief();
  assert.equal(prompts.length, 6);
  const money = [pos.value, pos.cost, engine.snapshot().totals.value, engine.ledger.cash].filter((v) => v > 100).map((v) => Math.round(v).toLocaleString('de-DE'));
  for (const p of prompts) {
    for (const m of money) assert.ok(!p.includes(m), `amount ${m} of the depot in a prompt`);
    assert.ok(!/\bStück\b|Einstand|Kaufkurs/.test(p)); assert.ok(!p.includes('demo-key'));
  }
  const page = await engine.company(NVDA); assert.equal(page.analyses.length, 1); assert.equal(page.questions.length, 1);
  assert.ok(engine.claudeJobs().every((j) => j.state === 'done' && j.promise === undefined));
});

test('Claude: a job can be cancelled, runs once, and asks again after a broken format', async () => {
  let calls = 0;
  const claude = { ...fake.claude, stream: (o) => { calls++; if (calls === 1) return new Promise((ok, no) => { o.signal.addEventListener('abort', () => no(Object.assign(new Error('Abgebrochen'), { cancelled: true }))); }); if (calls === 2) return Promise.reject(Object.assign(new Error('Format'), { retry: true, cost: 0.5 })); return fake.claude.stream(o); } };
  const { engine } = await make({ services: { claude } });
  const one = engine.companyAnalyse(NVDA), two = engine.companyAnalyse(NVDA); assert.equal(one, two, 'the same job is not started twice');
  while (!calls) await new Promise((r) => setTimeout(r, 5));
  engine.claudeCancel(`analyse|${NVDA}`); await assert.rejects(one, /Abgebrochen/); assert.equal(engine.claudeJobs()[0].state, 'cancelled');
  const a = await engine.companyAnalyse(NVDA); assert.equal(calls, 3); assert.ok(a.cost >= 0.5, 'the failed answer counts towards the cost');
});

test('journal: figures on the day, then against now, facts for the next entry', async () => {
  const { engine } = await make();
  await engine.company(NVDA);
  const j = engine.addJournal({ key: NVDA, kind: 'note', text: 'Erste Notiz' });
  assert.ok(j.figures.m.price > 0 && j.figures.m.pe > 0);
  engine.journal.find((x) => x.id === j.id).figures.m.pe = j.figures.m.pe * 2;
  const c = await engine.journalCompare(j.id); const pe = c.rows.find((r) => r.id === 'pe'); assert.equal(pe.better, true); assert.ok(pe.thenText && pe.nowText);
  const f = await engine.journalFacts(NVDA); assert.ok(f.lines.length >= 4 && f.results.text); assert.ok(f.changes.some((r) => r.id === 'pe')); assert.equal(f.last.id, j.id);
  // an entry written before the figures were loaded gets them afterwards
  await engine.watchAdd({ symbol: 'MSFT', name: 'Microsoft' }); const k = engine.addJournal({ key: 'W:MSFT', kind: 'note', text: 'Beobachten' });
  for (let i = 0; i < 200 && !engine.journal.find((x) => x.id === k.id).figures; i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(engine.journal.find((x) => x.id === k.id).figures);
});

test('kill criteria: checked for positions and for watched stocks', async () => {
  const { engine, notes } = await make();
  await engine.watchAdd({ symbol: 'MSFT', name: 'Microsoft' });
  engine.theses[NVDA] = { thesis: 'x', kill: ['ROIC unter 5 %', 'Bruttomarge unter 99 %'] }; engine.theses['W:MSFT'] = { thesis: 'y', kill: ['Umsatzwachstum unter 90 %'] };
  await engine.autoCheckKills({ keys: [NVDA], force: true }); await engine.autoCheckKills({ keys: ['W:MSFT'], force: true });
  const r = engine.theses[NVDA].autoKill.results; assert.equal(r['ROIC unter 5 %'].status, 'ok'); assert.equal(r['Bruttomarge unter 99 %'].status, 'verletzt');
  assert.equal(engine.theses['W:MSFT'].autoKill.results['Umsatzwachstum unter 90 %'].status, 'verletzt');
  assert.ok(notes.some(([, , x]) => x?.key === 'W:MSFT' && x.view === 'company'), 'the notification leads to the company page');
  const d = await engine.decisionCheck({ key: NVDA, side: 'buy', amount: 100 }); const ids = Object.fromEntries(d.checks.map((c) => [c.id, c.status])); assert.equal(ids.kill, 'stop'); assert.ok(ids.fundamental && ids.value);
});

test('ideas: rough selection, full check, one line per company', async () => {
  const { engine } = await make();
  const r = await engine.ideasSearch({ preset: 'abverkauft', market: 'us', count: 6 });
  assert.ok(r.rows.length >= 3); assert.equal(new Set(r.rows.map((x) => x.symbol)).size, r.rows.length);
  const good = r.rows.filter((x) => !x.missing); assert.ok(good.length && good.every((x) => x.check.total > 0 && x.criteria.total > 0));
  const score = (x) => x.criteria.pass / x.criteria.known; assert.ok(score(good[0]) >= score(good.at(-1)));
  const s = await engine.suggestSecurities('Küstenland'); assert.ok(s.some((x) => x.symbol === 'KSTN'), 'the search also finds stocks only EODHD knows');
});

test('live: trades move prices, a wrong scale is ignored, prices after hours stay apart', async () => {
  const { engine } = await make();
  engine.liveSync();
  const q = engine.quotes.NVDA, was = q.price, t = Date.now() + 1000;
  engine.onTick('us', { symbol: 'NVDA', price: was * 1.02, t, session: 'open' }); assert.equal(engine.quotes.NVDA.price, was * 1.02);
  engine.onTick('us', { symbol: 'NVDA', price: was * 9, t: t + 1, session: 'open' }); assert.equal(engine.quotes.NVDA.price, was * 1.02, 'not a price of this stock');
  engine.onTick('us', { symbol: 'NVDA', price: was * 1.01, t: t - 5000, session: 'open' }); assert.equal(engine.quotes.NVDA.price, was * 1.02, 'an older trade does not win');
  engine.onTick('us', { symbol: 'NVDA', price: was * 1.05, t: t + 2, session: 'extended-hours' }); assert.equal(engine.quotes.NVDA.price, was * 1.02); assert.equal(engine.quotes.NVDA.ext.price, was * 1.05);
  const patch = engine.livePatch(); assert.ok(patch.rows[NVDA].price > 0); assert.ok(Math.abs(Object.values(patch.rows).reduce((a, r) => a + r.weight, 0) - 100) < 1);
  // euros per bitcoin from dollars per bitcoin
  const btc = engine.quotes['BTC-EUR']; if (btc) { const usd = engine.quotes['EURUSD=X'].price; engine.onTick('crypto', { symbol: 'BTC-USD', price: btc.price * 1.01 * usd, t, session: 'open' }); assert.ok(Math.abs(engine.quotes['BTC-EUR'].price / btc.price - 1) < 0.02); }
  // the timer of the app does not keep Node running on its own (unref), so the test does while it waits
  const awake = setTimeout(() => {}, 10e3);
  const seen = await new Promise((ok) => { engine.once('live', ok); }); clearTimeout(awake); assert.ok(seen.totals.value > 0);
  engine.live.stop();
  engine.setSettings({ live: { enabled: false } }); engine.liveSync(); assert.equal(engine.live, null);
});

test('live: a price before the opening survives the next refresh', async () => {
  const { engine } = await make();
  engine.liveSync(); engine.live.stop();
  const q = engine.quotes.NVDA, t = Date.now() + 60e3; assert.equal(q.live, undefined, 'no regular trade yet');
  engine.onTick('us', { symbol: 'NVDA', price: q.price * 1.03, t, session: 'extended-hours' });
  await engine.refreshQuotes(); assert.equal(engine.quotes.NVDA.ext.time, t); assert.equal(engine.quotes.NVDA.live, undefined);
  engine.quotes.NVDA = { ...engine.quotes.NVDA, ext: { price: 1, time: 1000 } }; await engine.refreshQuotes(); assert.equal(engine.quotes.NVDA.ext, undefined, 'older than the last regular trade');
});

test('Claude: the workspace of the settings goes along with every request', async () => {
  const seen = []; const claude = { ...fake.claude, completeJson: async (o) => { seen.push(['short', o.workspace]); return { ok: true }; }, stream: async (o) => { seen.push(['long', o.workspace]); return fake.claude.stream(o); } };
  const { engine } = await make({ services: { claude } });
  await engine.testClaude(); await engine.companyAsk(NVDA, 'Wie hoch ist die Marge?');
  engine.setSettings({ claude: { workspace: 'wrkspc_01AbCdEf' } }); await engine.testClaude(); await engine.companyAsk(NVDA, 'Und die Schulden?');
  engine.setSettings({ claude: { workspace: 'böse\r\nx: y' } }); await engine.testClaude();
  assert.deepEqual(seen, [['short', ''], ['long', ''], ['short', 'wrkspc_01AbCdEf'], ['long', 'wrkspc_01AbCdEf'], ['short', '']]);
});

test('candles: every step has bars, indicators and the current price at the end', async () => {
  const { engine } = await make();
  for (const interval of ['5m', '1h', '1d', '1w']) {
    const k = await engine.candles({ symbol: 'NVDA', interval });
    assert.ok(k.bars.length > 40, interval); assert.equal(k.ind.rsi.length, k.bars.length); assert.ok(k.bars.every((b) => b[2] >= Math.max(b[1], b[4]) - 1e-9 && b[3] <= Math.min(b[1], b[4]) + 1e-9));
    assert.ok(k.bars.every((b, i) => !i || b[0] > k.bars[i - 1][0]), 'in order of time');
  }
  await assert.rejects(engine.candles({ symbol: 'NVDA', interval: '2m' }), /Zeitraum/);
});

test('EODHD key: the plan is asked first, a passing limit does not stick, a new key starts afresh', async () => {
  let minute = false; const seen = [];
  const http = async (url, o) => { const u = new URL(url); seen.push(u.pathname); if (minute && !/\/user/.test(u.pathname)) return { status: 429, headers: {}, data: 'Too many requests' }; return fake.providerHttp(url, o); };
  const { engine } = await make({ eodhd: '', services: { providerHttp: http } });
  await engine.setProviderKey('eodhd', 'demo-key-123456');
  await engine.company(NVDA);
  assert.equal(seen[0], '/api/user', 'the limits of the plan come before the first counted call');
  assert.ok(!seen.some((p) => /demo-key/.test(p)));
  minute = true;
  const x = await engine.companyExtras('W:MSFT'); assert.ok(Object.values(x).some((p) => p?.error && p.passing));
  assert.equal(engine.dataSourcesInfo().providers.find((p) => p.id === 'eodhd').lastError.includes('demo-key'), false);
  minute = false; await engine.setProviderKey('eodhd', 'other-key-654321');
  const y = await engine.companyExtras('W:MSFT'); assert.ok(y.news.data?.length, 'after a new key the areas are asked again at once');
  const chk = await engine.checkEodhd(); assert.equal(chk.areas.length, 10); assert.ok(chk.areas.every((a) => a.ok), JSON.stringify(chk.areas.filter((a) => !a.ok)));
  engine.clearProviderKey('eodhd'); assert.equal(engine.hasEodhd(), false); engine.liveSync(); assert.ok(!engine.live);
});

test('EODHD: an upgrade of the plan with the same key is noticed', async () => {
  let paid = false;
  const http = async (url, o) => { const u = new URL(url); if (u.pathname === '/api/user') return { status: 200, headers: {}, data: JSON.stringify({ subscriptionType: paid ? 'monthly' : 'free', apiRequests: 3, dailyRateLimit: paid ? 100000 : 20 }) }; if (!paid) return { status: 403, headers: {}, data: 'Only EOD data allowed for free users. Please, contact support@eodhistoricaldata.com to upgrade or activate your trial account.' }; return fake.providerHttp(url, o); };
  const { engine } = await make({ services: { providerHttp: http } });
  const before = await engine.company(NVDA); assert.equal(before.sources.statements, 'SEC'); assert.ok((await engine.companyExtras(NVDA)).insiders.error);
  assert.equal(engine.companyCache().bySymbol.NVDA.tried, true);
  paid = true;
  const chk = await engine.checkEodhd(); assert.ok(chk.areas.every((a) => a.ok));
  assert.equal((await engine.company(NVDA)).sources.statements, 'EODHD', 'no waiting until tomorrow'); assert.ok((await engine.companyExtras(NVDA)).insiders.data.length);
  assert.equal(engine.dsConfig('eodhd').perDay, 100000);
  // noticed on the way, without a click: a stream that was refused starts again
  let stopped = 0; engine.live?.stop(); const old = engine.live = { status: () => ({ some: false }), stop() { stopped++; } };
  engine.dsState('eodhd').server = { limit: 20, at: 0 }; engine._planAsked = 0; await engine.eodPlan();
  assert.equal(stopped, 1); assert.ok(engine.live && engine.live !== old); engine.live.stop();
});

test('live: places go to the depot first, whatever the market', async () => {
  const { engine } = await make();
  engine.watchlist = Array.from({ length: 70 }, (_, i) => ({ id: 'w' + i, symbol: `AA${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, name: 'x', decision: 'beobachten' }));
  const { feeds, map } = engine.liveWanted();
  assert.equal(map.size, 50); const all = Object.entries(feeds).flatMap(([f, l]) => l.map((s) => `${f}|${s}`)); assert.equal(all.length, 50);
  for (const p of engine.ledger.open) { const l = require('../src/services/eodhd').liveOf(engine.instruments[p.key]?.symbol || ''); if (l) assert.ok(map.has(`${l.feed}|${l.symbol}`), p.key); }
});

test('nothing of the user is lost: fund data on a dropped line, a second thesis after a purchase', async () => {
  let dead = false;
  const { engine } = await make({ services: { providerHttp: async (u, o) => { if (dead) throw new Error('weg'); return fake.providerHttp(u, o); } } });
  const ETF = 'IE00B4L5Y983'; const f = await engine.company(ETF); assert.ok(f.fund.holdings.length);
  dead = true; const g = await engine.company(ETF, { force: true }); assert.ok(g.fund.holdings.length, 'older data stays'); assert.ok(g.fund.stale); assert.equal(g.fund.at, f.fund.at, 'with its own date');
  engine.theses[NVDA] = { thesis: 'neu', kill: [] }; engine.theses['W:NVDA'] = { thesis: 'alt', kill: ['ROIC unter 10 %'] };
  engine.adoptWatched(); assert.equal(engine.theses[NVDA].thesis, 'neu'); assert.ok(engine.journal.some((j) => j.key === NVDA && /alt[\s\S]*ROIC unter 10 %/.test(j.text)));
});

test('build: the app never needs the demo files', () => {
  const root = path.join(__dirname, '../src');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]));
  for (const f of walk(root).filter((x) => /\.(js|html)$/.test(x) && !x.includes(`${path.sep}demo${path.sep}`))) assert.ok(!/(require\(|from |import\()\s*['"][^'"]*demo\//.test(fs.readFileSync(f, 'utf8')), f);
  // every engine function the window may call is there, in the app and in the demo
  const names = (file, re) => new Set([...fs.readFileSync(path.join(__dirname, '..', file), 'utf8').matchAll(re)].map((m) => m[1]));
  const list = fs.readFileSync(path.join(root, 'main/preload.js'), 'utf8').match(/METHODS = \[([\s\S]*?)\]/)[1].match(/'([a-zA-Z0-9]+)'/g).map((s) => s.slice(1, -1));
  const main = names('src/main/main.js', /^\s{2,}([a-zA-Z0-9]+)(?::|\()/gm), src = fs.readFileSync(path.join(root, 'main/main.js'), 'utf8'), demo = fs.readFileSync(path.join(__dirname, '../scripts/demo-server.js'), 'utf8');
  for (const m of list) { assert.ok(main.has(m) || new RegExp(`\\b${m}\\b`).test(src), `${m} missing in main.js`); assert.ok(new RegExp(`\\b${m}\\b`).test(demo), `${m} missing in the demo`); }
});

test('macro: government bonds of six countries, only what the source has', async () => {
  const { engine } = await make();
  const m = await engine.macro(); const by = Object.fromEntries(m.bonds.map((b) => [b.c, b]));
  assert.deepEqual(Object.keys(by), ['US', 'DE', 'FR', 'IT', 'GB', 'JP']);
  assert.equal(by.FR.y30, null, 'a missing maturity stays empty'); assert.ok(Math.abs(by.IT.spread - (by.IT.y10.now - by.DE.y10.now)) < 1e-9); assert.equal(by.DE.spread, undefined);
  assert.ok(m.regime.some((r) => /Bundesanleihen/.test(r.text))); assert.match(await engine.macroSheet(), /Staatsanleihen Japan: 2 Jahre/);
  // the list of all bonds cannot be read: the documented codes are tried
  const http = async (url, o) => (/exchange-symbol-list/.test(url) ? { status: 500, headers: {}, data: 'x' } : fake.providerHttp(url, o));
  const other = await make({ services: { providerHttp: http } }); const n = await other.engine.macro();
  assert.deepEqual(n.bonds.map((b) => b.c), ['US', 'DE', 'GB', 'JP']);
});

test('EODHD steps in for calendar, earnings dates and quotes', async () => {
  const down = async () => { throw new Error('nicht erreichbar'); };
  const { engine } = await make({ services: { tradingview: { ...fake.tradingview, earnings: down, economicCalendar: down }, yahoo: { ...fake.yahoo, earningsInfo: down } } });
  await engine.runCalendar();
  const titles = engine.calendar.events.map((e) => `${e.title}|${e.importance}`);
  assert.deepEqual(titles, ['Einzelhandelsumsätze|2', 'Fed-Zinsentscheid|3'], 'known releases by their importance, unknown ones left out');
  assert.ok(Object.values(engine.earnings.bySymbol).every((r) => r.source === 'EODHD' && r.next > Date.now()));
  // Yahoo has no quotes any more: the price moves on with EODHD
  const old = engine.quotes.NVDA; engine.quotes.NVDA = { ...old, price: old.price * 0.99, time: Date.now() - 3600e3 }; engine.svc.yahoo = { ...fake.yahoo, chart: down };
  await engine.refreshQuotes(); assert.ok(engine.quotes.NVDA.time > Date.now() - 3000e3); assert.equal(engine.status.quotes.ok, true);
});

test('docs: the rule document says what the code does', () => {
  const { text, FILE } = require('../scripts/rules-doc');
  assert.equal(fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n'), text(), 'run `npm run docs`');
});

test('backup: own work goes along, keys never do', async () => {
  const { engine } = await make({ eodhd: 'demo-key-123456', claude: 'sk-ant-demo-key-123456789012345678901234567890' });
  await engine.companyAnalyse(NVDA, { depth: 'schnell' });
  engine.setCriteria([{ figure: 'roic', op: '>=', value: 20 }]);
  const b = engine.backup();
  assert.match(b, /kurzfazit/); assert.match(b, /"figure": ?"roic"/);
  for (const place of [b, JSON.stringify(engine.snapshot()), JSON.stringify(engine.dataSourcesInfo())]) assert.ok(!/demo-key-1234|sk-ant-demo/.test(place));
  const other = await make({ eodhd: '', claude: '' });
  other.engine.restore(b);
  assert.equal(other.engine.criteriaInfo().own, true); assert.equal((await other.engine.company(NVDA)).analyses.length, 1);
});
