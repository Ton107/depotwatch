#!/usr/bin/env node
'use strict';
/**
 * Browser demo with made-up market data: `npm run demo`, then open http://localhost:5173
 * Runs the real engine with offline stand-in services and the sample transaction file.
 * Useful for trying Depotwatch without installing Electron and for working on the UI.
 */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/main/store');
const { Engine } = require('../src/main/engine');
const fake = require('../src/demo/fake-services');
const { makeTranches } = require('../src/core/tranches');
const { QUESTIONS, PROFILES } = require('../src/core/targets');
const { CLASSES } = require('../src/core/risk');
const { figureMeta } = require('../src/core/quality');

const PORT = Number(process.env.PORT) || 5173;
const ROOT = path.join(__dirname, '..', 'src', 'renderer');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depotwatch-demo-'));
const clients = new Set();
// Invented keys, so the demo shows the whole app: nothing here talks to EODHD or Claude.
// `npm run demo -- --ohne-keys` shows it without them.
const noKeys = process.argv.includes('--ohne-keys');
const demoSecrets = { keys: noKeys ? {} : { eodhd: 'demo-key-123456' }, claude: noKeys ? null : 'demo', getApiKey() { return this.claude; }, available: () => false, getKey(id) { return this.keys[id] || null; }, async setKey(id, k) { if (!/^[A-Za-z0-9._-]{8,128}$/.test(String(k || '').trim())) throw new Error('Das sieht nicht wie ein API-Key aus.'); this.keys[id] = String(k).trim(); return { persisted: false }; }, clearKey(id) { delete this.keys[id]; } };
const engine = new Engine({ store: new Store(dir), services: fake, secrets: demoSecrets, notify: (t, b) => console.log(`[Mitteilung] ${t}: ${b}`) });

engine.on('change', () => {
  const data = `event: state\ndata: ${JSON.stringify(engine.snapshot())}\n\n`;
  for (const res of clients) res.write(data);
});

engine.on('live', (patch) => {
  const data = `event: live\ndata: ${JSON.stringify(patch)}\n\n`;
  for (const res of clients) res.write(data);
});

const unsupported = () => { throw new Error('Im Demo-Modus nicht verfügbar. In der App öffnet sich hier ein Dateidialog.'); };
const API = {
  getState: () => engine.snapshot(),
  refresh: async () => { await engine.resolveSymbols(); await engine.refreshQuotes(); return true; },
  importFile: unsupported,
  importText: (name, text) => engine.importText(name, text),
  listTransactions: (q) => engine.listTransactions(q || {}),
  addTransaction: (t) => engine.addTransaction(t),
  deleteTransaction: (id) => engine.deleteTransaction(id),
  searchSymbols: (q) => engine.searchSymbols(String(q || '')),
  suggestSecurities: (q, o) => engine.suggestSecurities(String(q || ''), o || {}),
  quickQuote: (o) => engine.quickQuote(o || {}),
  setSymbol: (k, s) => engine.setSymbol(k, s),
  setInstrument: (k, p) => engine.setInstrument(k, p || {}),
  resolveSymbols: () => engine.resolveSymbols({ force: true }),
  chart: (q) => engine.chart(q || {}),
  runRadar: (o) => engine.runRadar(o || {}),
  runCalendar: () => engine.runCalendar(),
  exportIcs: unsupported,
  addToCalendar: (id) => { engine.eventIcs(String(id || '')); throw new Error('Im Demo-Modus nicht verfügbar. In der App öffnet sich hier dein Kalender und fragt, wo der Termin hin soll.'); },
  saveThesis: (k, t) => engine.saveThesis(k, t || {}),
  addJournal: (e) => engine.addJournal(e || {}),
  deleteJournal: (id) => engine.deleteJournal(id),
  saveAlert: (a) => engine.saveAlert(a || {}),
  deleteAlert: (id) => engine.deleteAlert(id),
  watchAdd: (w) => engine.watchAdd(w || {}),
  watchUpdate: (id, p) => engine.watchUpdate(id, p || {}),
  watchRemove: (id) => engine.watchRemove(id),
  setSettings: (p) => engine.setSettings(p || {}),
  setApiKey: (k) => { if (!/^sk-ant-/.test(String(k || ''))) throw new Error('Das sieht nicht wie ein Anthropic-API-Key aus (beginnt mit „sk-ant-“).'); demoSecrets.claude = 'demo'; engine.changed(); return { persisted: false }; },
  clearApiKey: () => { demoSecrets.claude = null; engine.changed(); return true; },
  setProviderKey: (id, k) => engine.setProviderKey(String(id || ''), k),
  clearProviderKey: (id) => engine.clearProviderKey(String(id || '')),
  setProviderConfig: (id, p) => engine.setProviderConfig(String(id || ''), p || {}),
  moveProvider: (id, d) => engine.moveProvider(String(id || ''), Number(d) || 0),
  testProvider: (id) => engine.testProvider(String(id || '')),
  providerUsage: () => engine.providerUsage(),
  checkUpdate: () => engine.checkUpdate({ force: true }),
  skipUpdate: (v) => engine.skipUpdate(v),
  testApiKey: () => engine.testClaude(),
  exportPositions: unsupported,
  exportTransactions: unsupported,
  backup: unsupported,
  restore: unsupported,
  resetAll: () => { engine.resetAll(); return true; },
  openExternal: () => true,
  showDataFolder: () => true,
  appInfo: () => ({ version: require('../package.json').version, electron: 'Demo', platform: 'demo', dataDir: dir, keychain: false, downloads: '~/Downloads' }),
  meta: () => ({ questions: QUESTIONS, profiles: PROFILES, classes: CLASSES, figures: figureMeta() }),
  refreshEarnings: () => engine.refreshEarnings({ force: true }),
  setEarningsDate: (sym, day) => engine.setEarningsDate(String(sym || ''), day || null),
  earningsReaction: (k) => engine.earningsReaction(k),
  fundamentals: (k, o) => engine.fundamentals(String(k || ''), o || {}),
  earningsDigest: (k) => engine.earningsDigest(String(k || '')),
  earningsSummary: (k) => engine.earningsSummary(String(k || '')),
  setRiskClass: (k, c) => engine.setRiskClass(k, c),
  computeRisk: () => engine.computeRisk({ force: true }),
  profileFor: (a) => engine.profileFor(a || {}),
  distributeSavings: (a) => engine.distributeSavings(Number(a) || 0),
  rebalancePlan: () => engine.rebalancePlan(),
  riskReport: () => engine.riskReport(),
  behaviorReport: () => engine.behaviorReport(),
  monthlyReturns: () => engine.monthlyReturns(),
  contributions: (r) => engine.contributions(String(r || 'YTD')),
  chartEvents: (o) => engine.chartEvents(o || {}),
  chartOverlay: (o) => engine.chartOverlay(o || {}),
  eventHeadlines: (o) => engine.eventHeadlines(o || {}),
  decisionCheck: (p) => engine.decisionCheck(p || {}),
  saveDecision: (p) => engine.saveDecision(p || {}),
  previewTranches: (p) => makeTranches(p || {}),
  savePlan: (p) => engine.savePlan(p || {}),
  deletePlan: (id) => engine.deletePlan(id),
  weeklyReview: () => engine.weeklyReview(),
  reportData: (y) => engine.reportData(y),
  exportReport: unsupported,
  reportReady: () => true,
  devilsAdvocate: (k) => engine.devilsAdvocate(k),
  testConnections: () => engine.testConnections(),
  // companies, Claude, ideas, macro
  company: (id, o) => engine.company(String(id || ''), o || {}),
  companyLook: (o) => engine.companyLook(o || {}),
  companyTable: () => engine.companyTable(),
  companyLoadAll: (o) => engine.companyLoadAll(o || {}),
  companyExtras: (id, o) => engine.companyExtras(String(id || ''), { force: Boolean(o?.force) }),
  companyAssume: (id, p) => engine.companyAssume(String(id || ''), p || {}),
  companyAnalyse: (id, o) => engine.companyAnalyse(String(id || ''), o || {}),
  companyAsk: (id, q, o) => engine.companyAsk(String(id || ''), q, o || {}),
  companyCompare: (ids, o) => engine.companyCompare(ids, o || {}),
  analysisById: (id, a) => engine.analysisById(String(id || ''), a),
  deleteAnalysis: (id, a) => engine.deleteAnalysis(String(id || ''), a),
  deleteQuestion: (id, at) => engine.deleteQuestion(String(id || ''), at),
  setCriteria: (l) => engine.setCriteria(l),
  lookThrough: () => engine.lookThrough(),
  journalFacts: (id) => engine.journalFacts(String(id || '')),
  journalWrite: (id, o) => engine.journalWrite(String(id || ''), o || {}),
  journalCompare: (id) => engine.journalCompare(String(id || '')),
  updateJournal: (id, p) => engine.updateJournal(String(id || ''), p || {}),
  depotCheck: (o) => engine.depotCheck(o || {}),
  claudeJobs: () => engine.claudeJobs(),
  claudeCancel: (id) => engine.claudeCancel(id),
  claudeOptions: () => engine.claudeOptions(),
  candles: (o) => engine.candles({ symbol: String(o?.symbol || ''), interval: o?.interval }),
  ideasInfo: () => engine.ideasInfo(),
  ideasSearch: (q) => engine.ideasSearch(q || {}),
  macro: (o) => engine.macro(o || {}),
  macroBrief: (o) => engine.macroBrief(o || {}),
  checkEodhd: () => engine.checkEodhd(),
  liveInfo: () => engine.liveInfo(),
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: state\ndata: ${JSON.stringify(engine.snapshot())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname.startsWith('/api/') && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 30e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const fn = API[url.pathname.slice(5)];
        if (!fn) throw new Error('Unbekannte Funktion');
        const result = await fn(...JSON.parse(body || '[]'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result: result === undefined ? null : result }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(e.message || e) }));
      }
    });
    return;
  }
  if (url.pathname === '/favicon.ico') { res.writeHead(302, { Location: '/icon.png' }); res.end(); return; }
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  if (engine.hasEodhd()) await engine.eodPlan();
  if (!process.argv.includes('--empty')) {
    engine.importText('beispiel.csv', fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'traderepublic-sample.csv'), 'utf8'));
    await engine.resolveSymbols();
    await engine.refreshQuotes();
    await engine.ensureLogos();
    await engine.runCalendar();
    await engine.runRadar();
    engine.setSettings({ setupDone: true, profile: { answers: { goal: 0, horizon: 3, drop: 2, loss: 1, experience: 1, reserve: 2 }, id: 'wachstum', name: 'Wachstumsorientiert', score: 13 }, targets: { byClass: { 1: 40, 2: 25, 3: 20, 4: 10, 5: 5 }, tolerance: 5, savingsRate: 500 } });
    engine.saveThesis('US67066G1040', { type: 'wachstum', thesis: 'Rechenzentren brauchen auf Jahre mehr Rechenleistung. Die Software-Plattform bindet Entwickler an die Hardware.', kill: ['Bruttomarge dauerhaft unter 60 %', 'Großkunden wechseln zu eigenen Chips', 'Exportverbot für den Großteil des China-Geschäfts'], kpis: ['Umsatz Rechenzentren', 'Bruttomarge', 'Auftragsbestand'], horizon: '2–5 Jahre', reviewDate: '2026-12-01', conviction: 4 });
    engine.addJournal({ key: 'US67066G1040', kind: 'decision', text: 'Zweite Tranche gekauft. Rücksetzer nach Zahlen, These unverändert.', date: '2025-06-20T10:00:00Z' });
    engine.saveAlert({ key: 'US67066G1040', kind: 'below', value: 140, note: 'Tranche 3' });
    await engine.watchAdd({ symbol: 'ASML.AS', name: 'ASML Holding', reason: 'Monopol bei EUV-Lithografie. Bewertung gerade zu hoch, warte auf Rücksetzer.', decision: 'verworfen' });
    await engine.watchAdd({ symbol: 'MSFT', name: 'Microsoft', reason: 'Cloud und Software mit hoher Kapitalrendite. Einstieg in Tranchen.', decision: 'beobachten', targetPrice: 470 });
    await engine.savePlan({ symbol: 'MSFT', name: 'Microsoft', budget: 1500, count: 3, mode: 'price', stepPct: 6 });
    await engine.refreshEarnings({ force: true });
    await engine.portfolioHistory().catch(() => null);
    await engine.computeRisk({ force: true });
    await engine.chart({ key: 'portfolio', range: '1Y' });
    if (!process.argv.includes('--schnell')) {
      await engine.companyLoadAll();
      await engine.companyTable();
      if (!noKeys) {
        process.env.NODE_TEST_CONTEXT = 'demo'; // the canned answers come without waiting while the example is built
        await engine.companyAnalyse('US67066G1040').catch((e) => console.log(e.message));
        delete process.env.NODE_TEST_CONTEXT;
      }
      // an older entry with the figures of that day, so "damals und heute" has something to show
      const old = engine.journal.find((j) => j.key === 'US67066G1040');
      const now = engine.figuresNow('US67066G1040');
      if (old && now) { const m = now.m || now; old.figures = JSON.parse(JSON.stringify(now)); const t = old.figures.m || old.figures; for (const [k, f] of Object.entries({ price: 0.86, revenue: 0.62, fcf: 0.58, pe: 1.18, peForward: 1.1, revenueGrowth: 1.35, grossMargin: 0.985, operatingMargin: 0.96, fcfYield: 0.8, rank: 1.2 })) if (Number.isFinite(t[k])) t[k] = Math.round(t[k] * f * 100) / 100; void m; engine.save('journal'); }
    }
  }
  engine.liveSync();
  await engine.checkUpdate().catch(() => {});
  server.listen(PORT, () => console.log(`Depotwatch-Demo: http://localhost:${PORT}  (erfundene Kurse, Daten in ${dir})`));
})();
