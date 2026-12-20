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
  assert.ok(d1.points.length > 10);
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
