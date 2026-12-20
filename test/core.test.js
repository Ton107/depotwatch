'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parseCsv, parseNumber, toCsv } = require('../src/core/csv');
const { importCsv } = require('../src/core/importers');
const { mergeTransactions, cashEffect } = require('../src/core/model');
const { buildLedger, holdingsTimeline } = require('../src/core/ledger');
const { buildHistory, sliceReturns, benchmarkByPosition } = require('../src/core/history');
const { estimateYear } = require('../src/core/tax');
const { chooseYahooSymbol, tradingViewCandidates, cryptoSymbol } = require('../src/core/symbols');
const { evaluateAlerts } = require('../src/core/alerts');

const fixture = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('csv: quotes, delimiters, BOM', () => {
  const { headers, records } = parseCsv('\ufeff"a";"b c"\n"1;2";"x ""y"""\r\n3;4\n');
  assert.deepEqual(headers, ['a', 'b c']);
  assert.equal(records[0].a, '1;2');
  assert.equal(records[0]['b c'], 'x "y"');
  assert.equal(records[1].a, '3');
});

test('csv: German and English numbers', () => {
  assert.equal(parseNumber('1.234,56'), 1234.56);
  assert.equal(parseNumber('1,234.56'), 1234.56);
  assert.equal(parseNumber('95,50'), 95.5);
  assert.equal(parseNumber('-0.37'), -0.37);
  assert.equal(parseNumber('1,421666'), 1.421666);
  assert.equal(parseNumber('12 €'), 12);
  assert.ok(Number.isNaN(parseNumber('')));
  assert.match(toCsv(['a', 'b'], [['x;y', 2]]), /"x;y";2/);
});

test('Trade Republic import maps all booking types', () => {
  const res = importCsv(fixture('traderepublic-sample.csv'));
  assert.equal(res.format, 'Trade Republic');
  const types = res.transactions.reduce((m, t) => ((m[t.type] = (m[t.type] || 0) + 1), m), {});
  assert.equal(types.BUY, 11);
  assert.equal(types.SELL, 3);
  assert.equal(types.DIVIDEND, 3);
  assert.equal(types.INTEREST, 1);
  assert.equal(types.TAX_REFUND, 1);
  assert.equal(types.DEPOSIT, 2);
  assert.equal(types.WITHDRAWAL, 1);
  const div = res.transactions.find((t) => t.type === 'DIVIDEND' && t.key === 'US02079K3059');
  assert.equal(div.amount, 1.4);
  assert.equal(div.tax, 0.37);
  const topUp = res.transactions.find((t) => t.type === 'DEPOSIT' && t.fee);
  assert.equal(cashEffect(topUp), 498);
  const btc = res.transactions.find((t) => t.key === 'BTC');
  assert.equal(btc.assetClass, 'CRYPTO');
  assert.ok(res.warnings.some((w) => /Derivate/.test(w)));
  // no personal fields are carried over
  assert.ok(res.transactions.every((t) => !('counterparty_iban' in t) && !('counterparty_name' in t)));
});

test('re-import skips duplicates', () => {
  const a = importCsv(fixture('traderepublic-sample.csv')).transactions;
  const m1 = mergeTransactions([], a);
  const m2 = mergeTransactions(m1.all, a);
  assert.equal(m2.added, 0);
  assert.equal(m2.skipped, a.length);
});

test('ledger: average cost, FIFO, realized gains, income', () => {
  const txs = importCsv(fixture('traderepublic-sample.csv')).transactions;
  const L = buildLedger(txs);
  const nvda = L.positions.find((p) => p.key === 'US67066G1040');
  // bought 10 @105 (+1) and 5 @125 (+1) => cost 1677, avg 111.8 ; sold 5 @150 (-1 fee)
  close(nvda.shares, 10);
  close(nvda.avgCost, 111.8, 0.001);
  close(nvda.realized, 749 - 559, 0.01);         // avg cost: 5 * 111.8 = 559
  close(nvda.realizedFifo, 749 - 5 * 105.1, 0.01); // FIFO: first lot cost 105.1/share
  const sap = L.closed.find((p) => p.key === 'DE0007164600');
  close(sap.realized, (1350 - 1) - 1251, 0.01);
  const y25 = L.years['2025'];
  close(y25.dividends, 44.6);
  close(y25.interest, 12.4);
  close(y25.taxPaid, 11.39 + 3.27 + 25 + 0.37);
  close(y25.taxRefund, 14.1);
  close(y25.realizedFifo.DERIVATIVE, (155 - 1) - (210 + 1));
  assert.equal(L.open.length, 6);
  assert.ok(L.cash > 0);
});

test('ledger warns about selling more than held', () => {
  const txs = [
    { id: 'a', date: '2025-01-01T00:00:00Z', type: 'BUY', key: 'X', name: 'X', assetClass: 'STOCK', shares: 1, price: 10, amount: 10, fee: 0, tax: 0 },
    { id: 'b', date: '2025-02-01T00:00:00Z', type: 'SELL', key: 'X', name: 'X', assetClass: 'STOCK', shares: 2, price: 12, amount: 24, fee: 0, tax: 0 },
  ];
  const L = buildLedger(txs);
  assert.ok(L.warnings[0].includes('verkauft'));
  assert.equal(L.open.length, 0);
});

test('generic import: German transaction list and holdings snapshot', () => {
  const g = importCsv(fixture('generic-de.csv'));
  assert.equal(g.format, 'Allgemeines CSV');
  assert.equal(g.transactions.length, 4);
  const sell = g.transactions.find((t) => t.type === 'SELL');
  assert.equal(sell.amount, 450);
  assert.equal(sell.tax, 3.5);
  assert.equal(sell.date.slice(0, 10), '2025-09-02');
  const s = importCsv(fixture('snapshot.csv'));
  assert.equal(s.format, 'Bestandsliste');
  const L = buildLedger(s.transactions, { includeFees: true });
  close(L.positions.find((p) => p.key === 'DE0008404005').avgCost, 351.7, 0.001);
});

test('history: value, time-weighted return and benchmark replay', () => {
  const txs = [
    { id: '1', date: '2025-01-01T10:00:00Z', type: 'BUY', key: 'A', shares: 10, price: 10, amount: 100, fee: 0, tax: 0 },
    { id: '2', date: '2025-01-03T10:00:00Z', type: 'BUY', key: 'A', shares: 10, price: 20, amount: 200, fee: 0, tax: 0 },
  ];
  const prices = { A: [['2025-01-01', 10], ['2025-01-02', 20], ['2025-01-03', 20], ['2025-01-04', 10]] };
  const bench = [['2025-01-01', 100], ['2025-01-02', 100], ['2025-01-03', 100], ['2025-01-04', 100]];
  const { points } = buildHistory({ transactions: txs, prices, benchmark: bench, to: '2025-01-04' });
  assert.equal(points.length, 4);
  close(points[1].value, 200);
  close(points[1].twr, 1);          // doubled
  close(points[2].value, 400);
  close(points[2].twr, 1);          // the second buy is a flow, not performance
  close(points[3].value, 200);
  close(points[3].twr, 0);          // halved: back to +0 %
  close(points[3].bench, 300);      // the same money in a flat benchmark
  close(points[3].invested, 300);
  const sl = sliceReturns(points.slice(1));
  close(sl[2].ret, -0.5);
  // the chart's gain in a range must not count the second buy (200 €) as profit
  close(sl[1].netIn, 200);
  close(sl[1].value - sl[0].value - sl[1].netIn, 0);
  close(sl[2].value - sl[0].value - sl[2].netIn, -200);
  const byPos = benchmarkByPosition([{ key: 'A', lots: [{ date: '2025-01-01', shares: 20, costPerShare: 15 }] }], bench, { A: 200 });
  close(byPos.A.benchValue, 300);
  close(byPos.A.diff, -100);
  assert.equal(holdingsTimeline(txs).length, 2);
});

test('tax estimate: loss pots, allowance, partial exemption', () => {
  const t = estimateYear({ realizedFifo: { STOCK: -200, FUND: 1000, DERIVATIVE: 0 }, dividends: 300, interest: 100, taxPaid: 0, taxRefund: 0 }, { allowance: 1000 });
  // stock losses cannot offset the rest: taxable = 700 (fund after 30 %) + 400 income = 1100
  close(t.taxable, 1100);
  close(t.stockLossCarry, 200);
  close(t.remainingAllowance, 0);
  close(t.estimate, 100 * 0.25 * 1.055, 0.01);
  const t2 = estimateYear({ realizedFifo: { STOCK: 500, DERIVATIVE: -800 }, dividends: 0, interest: 0 });
  close(t2.taxable, 0);
  close(t2.generalLossCarry, 300);
  const church = estimateYear({ realizedFifo: { STOCK: 2000 }, dividends: 0, interest: 0 }, { churchRate: 0.09 });
  close(church.estimate, 1000 * 0.25 / 1.0225 * (1 + 0.055 + 0.09), 0.01);
});

test('symbols: choosing listings and TradingView candidates', () => {
  const results = [
    { symbol: 'NVD.DE', exchange: 'GER', quoteType: 'EQUITY' },
    { symbol: 'NVDA', exchange: 'NMS', quoteType: 'EQUITY' },
  ];
  assert.equal(chooseYahooSymbol(results, { isin: 'US67066G1040', assetClass: 'STOCK' }), 'NVDA');
  const etf = [{ symbol: 'IWDA.AS', exchange: 'AMS', quoteType: 'ETF' }, { symbol: 'EUNL.DE', exchange: 'GER', quoteType: 'ETF' }];
  assert.equal(chooseYahooSymbol(etf, { isin: 'IE00B4L5Y983', assetClass: 'FUND' }), 'EUNL.DE');
  assert.deepEqual(tradingViewCandidates('3750.HK'), ['HKEX:3750']);
  assert.deepEqual(tradingViewCandidates('SHL.DE'), ['XETR:SHL']);
  assert.deepEqual(tradingViewCandidates('BTC-EUR'), []);
  assert.equal(cryptoSymbol('btc', 'EUR'), 'BTC-EUR');
});

test('alerts fire once and re-arm only by the user', () => {
  const alerts = [
    { id: 'a', key: 'X', name: 'X', kind: 'below', value: 100, active: true },
    { id: 'b', key: 'X', name: 'X', kind: 'move', value: 5, active: true },
  ];
  const q = { X: { price: 95, dayPct: -6, currency: 'EUR' } };
  const r1 = evaluateAlerts(alerts, q, {}, '2026-01-01');
  assert.equal(r1.fired.length, 2);
  assert.equal(r1.alerts[0].active, false);
  const r2 = evaluateAlerts(r1.alerts, q, {}, '2026-01-01');
  assert.equal(r2.fired.length, 0);
  const r3 = evaluateAlerts(r1.alerts, q, {}, '2026-01-02');
  assert.equal(r3.fired.length, 1);
});
