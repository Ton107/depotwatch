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

const PORT = Number(process.env.PORT) || 5173;
const ROOT = path.join(__dirname, '..', 'src', 'renderer');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depotwatch-demo-'));
const clients = new Set();
const engine = new Engine({ store: new Store(dir), services: fake, notify: (t, b) => console.log(`[Mitteilung] ${t}: ${b}`) });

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
  setSymbol: (k, s) => engine.setSymbol(k, s),
  setInstrument: (k, p) => engine.setInstrument(k, p || {}),
  resolveSymbols: () => engine.resolveSymbols({ force: true }),
  chart: (q) => engine.chart(q || {}),
  runRadar: (o) => engine.runRadar(o || {}),
  runCalendar: () => engine.runCalendar(),
  exportIcs: unsupported,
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
  testApiKey: unsupported,
  exportPositions: unsupported,
  exportTransactions: unsupported,
  backup: unsupported,
  restore: unsupported,
  resetAll: () => { engine.resetAll(); return true; },
  openExternal: () => true,
  showDataFolder: () => true,
  appInfo: () => ({ version: require('../package.json').version, electron: 'Demo', platform: 'demo', dataDir: dir, keychain: false }),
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
    engine.saveThesis('US67066G1040', { thesis: 'Rechenzentren brauchen auf Jahre mehr Rechenleistung. Die Software-Plattform bindet Entwickler an die Hardware.', kill: ['Bruttomarge dauerhaft unter 60 %', 'Großkunden wechseln zu eigenen Chips', 'Exportverbot für den Großteil des China-Geschäfts'], horizon: '2–5 Jahre', reviewDate: '2026-12-01', conviction: 4 });
    engine.addJournal({ key: 'US67066G1040', kind: 'decision', text: 'Zweite Tranche gekauft. Rücksetzer nach Zahlen, These unverändert.', date: '2025-06-20T10:00:00Z' });
    engine.saveAlert({ key: 'US67066G1040', kind: 'below', value: 140, note: 'Tranche 3' });
    await engine.watchAdd({ symbol: 'ASML.AS', name: 'ASML Holding', reason: 'Monopol bei EUV-Lithografie. Bewertung gerade zu hoch, warte auf Rücksetzer.', decision: 'verworfen' });
    await engine.chart({ key: 'portfolio', range: '1Y' });
  }
  server.listen(PORT, () => console.log(`Depotwatch-Demo: http://localhost:${PORT}  (erfundene Kurse, Daten in ${dir})`));
})();
