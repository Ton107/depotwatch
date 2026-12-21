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

const PORT = Number(process.env.PORT) || 5173;
const ROOT = path.join(__dirname, '..', 'src', 'renderer');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depotwatch-demo-'));
const clients = new Set();
// keys for the optional data providers live in memory in the demo
const demoSecrets = { keys: {}, getApiKey: () => null, available: () => false, getKey(id) { return this.keys[id] || null; }, async setKey(id, k) { if (!/^[A-Za-z0-9._-]{8,128}$/.test(String(k || '').trim())) throw new Error('Das sieht nicht wie ein API-Key aus.'); this.keys[id] = String(k).trim(); return { persisted: false }; }, clearKey(id) { delete this.keys[id]; } };
const engine = new Engine({ store: new Store(dir), services: fake, secrets: demoSecrets, notify: (t, b) => console.log(`[Mitteilung] ${t}: ${b}`) });

engine.on('change', () => {
  const data = `event: state\ndata: ${JSON.stringify(engine.snapshot())}\n\n`;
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
  setApiKey: unsupported,
  clearApiKey: () => true,
  setProviderKey: (id, k) => engine.setProviderKey(String(id || ''), k),
  clearProviderKey: (id) => engine.clearProviderKey(String(id || '')),
  setProviderConfig: (id, p) => engine.setProviderConfig(String(id || ''), p || {}),
  moveProvider: (id, d) => engine.moveProvider(String(id || ''), Number(d) || 0),
  testProvider: (id) => engine.testProvider(String(id || '')),
  providerUsage: () => engine.providerUsage(),
  checkUpdate: () => engine.checkUpdate({ force: true }),
  skipUpdate: (v) => engine.skipUpdate(v),
  testApiKey: unsupported,
  exportPositions: unsupported,
  exportTransactions: unsupported,
  backup: unsupported,
  restore: unsupported,
  resetAll: () => { engine.resetAll(); return true; },
  openExternal: () => true,
  showDataFolder: () => true,
  appInfo: () => ({ version: require('../package.json').version, electron: 'Demo', platform: 'demo', dataDir: dir, keychain: false, downloads: '~/Downloads' }),
  meta: () => ({ questions: QUESTIONS, profiles: PROFILES, classes: CLASSES }),
  refreshEarnings: () => engine.refreshEarnings({ force: true }),
  setEarningsDate: (sym, day) => engine.setEarningsDate(String(sym || ''), day || null),
  earningsReaction: (k) => engine.earningsReaction(k),
  fundamentals: (k, o) => engine.fundamentals(String(k || ''), o || {}),
  earningsDigest: (k) => engine.earningsDigest(String(k || '')),
  earningsSummary: async (k) => { const orig = engine.secrets; engine.secrets = Object.assign(Object.create(orig), { getApiKey: () => 'demo' }); try { return await engine.earningsSummary(String(k || '')); } finally { engine.secrets = orig; } },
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
  // the demo has no key: answer with the canned example of the fake services
  devilsAdvocate: async (k) => { const orig = engine.secrets; engine.secrets = Object.assign(Object.create(orig), { getApiKey: () => 'demo' }); try { return await engine.devilsAdvocate(k); } finally { engine.secrets = orig; } },
  testConnections: () => engine.testConnections(),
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
  }
  await engine.checkUpdate().catch(() => {});
  server.listen(PORT, () => console.log(`Depotwatch-Demo: http://localhost:${PORT}  (erfundene Kurse, Daten in ${dir})`));
})();
