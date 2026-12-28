'use strict';
// Company accounts, valuation, rules and the readers of the sources. All figures are invented and
// small enough to check by hand.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core/company');
const V = require('../src/core/valuation');
const Q = require('../src/core/quality');
const S = require('../src/core/sec');
const E = require('../src/services/eodhd');

const close = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≉ ${b}`);
const M = 1e6;
const YEARS = ['2025-12-31', '2024-12-31', '2023-12-31', '2022-12-31', '2021-12-31', '2020-12-31'];

/** Accounts in the format of EODHD: amounts as text, 0 where nothing is known. */
function answer({ quarters = true } = {}) {
  const yearly = {}, cash = {}, sheet = {};
  YEARS.forEach((end, i) => {
    const rev = [1000, 900, 800, 750, 700, 620][i];
    yearly[end] = { date: end, filing_date: `${Number(end.slice(0, 4)) + 1}-03-01`, currency_symbol: 'EUR', totalRevenue: String(rev * M), grossProfit: String(rev * 0.5 * M), operatingIncome: String(rev * 0.2 * M), ebitda: String(rev * 0.25 * M), netIncome: String(rev * 0.12 * M), incomeBeforeTax: String(rev * 0.16 * M), incomeTaxExpense: String(rev * 0.04 * M), interestExpense: String(10 * M), researchDevelopment: 0 };
    cash[end] = { date: end, totalCashFromOperatingActivities: String(rev * 0.18 * M), capitalExpenditures: String(rev * 0.06 * M), freeCashFlow: null, dividendsPaid: String(-20 * M), salePurchaseOfStock: String(-30 * M), stockBasedCompensation: '0' };
    sheet[end] = { date: end, cash: String(50 * M), shortTermInvestments: String(100 * M), cashAndShortTermInvestments: String(150 * M), shortLongTermDebtTotal: String(350 * M), totalStockholderEquity: String(500 * M), totalAssets: String(1200 * M), totalCurrentAssets: String(400 * M), totalCurrentLiabilities: String(200 * M), inventory: String(80 * M), netReceivables: String(120 * M), goodWill: '0', commonStockSharesOutstanding: String(100 * M) };
  });
  const qi = {}, qc = {}, qs = {}, share = {};
  if (quarters) {
    const ends = ['03-31', '06-30', '09-30', '12-31'];
    for (const [k, y] of [[0, '2025'], [1, '2024'], [2, '2023']]) {
      ends.forEach((e, i) => {
        const end = `${y}-${e}`, rev = [1000, 900, 800][k] * [0.23, 0.24, 0.26, 0.27][i];
        qi[end] = { ...yearly[`${y}-12-31`], date: end, filing_date: '', totalRevenue: String(rev * M), grossProfit: String(rev * 0.5 * M), operatingIncome: String(rev * 0.2 * M), ebitda: String(rev * 0.25 * M), netIncome: String(rev * 0.12 * M), incomeBeforeTax: String(rev * 0.16 * M), incomeTaxExpense: String(rev * 0.04 * M), interestExpense: String(2.5 * M) };
        qc[end] = { date: end, totalCashFromOperatingActivities: String(rev * 0.18 * M), capitalExpenditures: String(rev * 0.06 * M), dividendsPaid: String(-5 * M), salePurchaseOfStock: String(-7.5 * M) };
        qs[end] = { ...sheet[`${y}-12-31`], date: end };
        share[end] = { dateFormatted: end, shares: 100 * M };
      });
    }
  }
  return {
    General: { Name: 'Muster AG', CurrencyCode: 'EUR', Sector: 'Industrials', Industry: 'Machinery', CountryName: 'Germany' }, Highlights: { MarketCapitalization: 2000 * M, WallStreetTargetPrice: 24, PERatio: 16.7 },
    Financials: { Income_Statement: { yearly, quarterly: qi }, Cash_Flow: { yearly: cash, quarterly: qc }, Balance_Sheet: { yearly: sheet, quarterly: qs } }, outstandingShares: { quarterly: share },
    Earnings: { History: Object.fromEntries(Object.keys(qi).map((end) => [end, { date: end, reportDate: C.addDays(end, 40), epsActual: 0.3, epsEstimate: 0.28, surprisePercent: 7.1 }])), Trend: { Annual: { '2026-12-31': { date: '2026-12-31', period: '0y', type: 'yearly', earningsEstimateAvg: '1.32', revenueEstimateAvg: String(1100 * M), revenueEstimateGrowth: '0.10' }, '2027-12-31': { date: '2027-12-31', period: '+1y', type: 'yearly', earningsEstimateAvg: '1.45', revenueEstimateAvg: String(1180 * M), revenueEstimateGrowth: '0.0727' } } } },
  };
}
const dossier = (o) => C.assemble([C.fromEodhd(answer(o))], { symbol: 'MUS.DE', name: 'Muster AG' });
/** Monthly closes rising from 10 to 20 over six years. */
const PRICES = Array.from({ length: 73 }, (_, i) => { const d = new Date(Date.UTC(2020, 1 + i, 0)); return [d.toISOString().slice(0, 10), 10 + (10 * i) / 72]; });

test('accounts: EODHD answer becomes rows with correct ratios', () => {
  const d = dossier();
  assert.equal(d.currency, 'EUR');
  assert.equal(d.annual.length, 6);
  assert.equal(d.perYear, 4);
  const a = C.analyse(d, { splits: [] }), y = a.years[0];
  assert.equal(y.rnd, undefined, 'zero means: not available');
  close(y.fcf, 120 * M);
  close(y.grossMargin, 50); close(y.operatingMargin, 20); close(y.netMargin, 12); close(y.fcfMargin, 12);
  close(y.revenueYoY, (1000 / 900 - 1) * 100);
  close(y.netDebt, 200 * M); close(y.netDebtEbitda, 200 / 250); close(y.interestCover, 20); close(y.currentRatio, 2);
  // 200 operating profit less 25 % tax on 700 capital (500 equity + 350 debt - 150 cash)
  close(y.roic, (200 * 0.75 / 700) * 100); close(y.roe, 24);
  close(y.eps, 1.2); assert.equal(y.buyback, 30 * M); assert.equal(y.dividends, 20 * M);
  assert.equal(y.known, '2026-02-09', 'published with the report, not at the end of the year');
  close(a.now.revenue, 1000 * M); close(a.now.epsAdj, 1.2);
  assert.equal(a.quarters[0].label, 'Dez 25'); close(a.quarters[0].revenueYoY, (1000 / 900 - 1) * 100);
  assert.equal(a.quarters[0].roic, undefined, 'no return on capital for a single quarter');
  close(C.cagr(a.years, 'revenue', 5).value, ((1000 / 620) ** 0.2 - 1) * 100);
  assert.deepEqual(d.estimates.map((e) => [e.period, e.eps]), [['0y', 1.32], ['+1y', 1.45]], 'annual and quarterly estimates of the newer format');
});

test('accounts: splits, half-year reporters and contradictions between reports', () => {
  const row = (end, shares, assets = 100) => ({ end, revenue: 10, netIncome: 1, shares, assets });
  const known = C.adjustSplits([row('2024-12-31', 400), row('2019-12-31', 100), row('2013-12-31', 14)], [['2014-06-09', 7], ['2020-08-31', 4]]);
  assert.deepEqual(known.map((r) => r.shares), [400, 400, 392], 'both splits count for the oldest row');
  const guessed = C.adjustSplits([row('2024-12-31', 1000), row('2023-12-31', 100), row('2022-12-31', 100)], undefined);
  assert.deepEqual(guessed.map((r) => r.shares), [1000, 1000, 1000]);
  const merger = C.adjustSplits([row('2024-12-31', 200, 210), row('2023-12-31', 100, 100)], undefined);
  assert.deepEqual(merger.map((r) => r.shares), [200, 100], 'twice the shares and twice the assets is a merger');
  assert.deepEqual(C.splitOptions('2012-01-01', [['2014-06-09', 7], ['2020-08-31', 4]]), [1, 4, 28]);

  // a half-year report cut into two equal quarters is put together again
  const j = answer({ quarters: false });
  const half = [];
  for (const y of [2025, 2024, 2023]) for (const [h, r] of [['12-31', 260], ['09-30', 260], ['06-30', 240], ['03-31', 240]]) half.push([`${y}-${h}`, { date: `${y}-${h}`, currency_symbol: 'EUR', totalRevenue: String(r * M), netIncome: String(r * 0.1 * M) }]);
  j.Financials.Income_Statement.quarterly = Object.fromEntries(half);
  const d = C.assemble([C.fromEodhd(j)], {});
  assert.equal(d.even, 'half'); assert.equal(d.perYear, 2); close(d.quarterly[0].revenue, 520 * M);
  const notes = C.dataNotes(d, C.analyse(d, { splits: [] }));
  assert.ok(notes.some((n) => /halbjährlich/.test(n.text)));

  const bad = answer(); bad.Financials.Cash_Flow.yearly['2025-12-31'].totalCashFromOperatingActivities = String(400 * M);
  const b = C.assemble([C.fromEodhd(bad)], {});
  assert.ok(C.dataNotes(b, C.analyse(b, { splits: [] })).some((n) => n.level === 'warn' && /Freier Cashflow/.test(n.text)), 'quarters that do not add up to the year are named');
});

test('valuation: the past only uses figures that were published by then', () => {
  const price = (day) => PRICES.find((p) => p[0].startsWith(day))[1];
  const at = (v, day) => v.points.find((p) => p.day.startsWith(day));
  const d = dossier(), a = C.analyse(d, { splits: [] });
  const v = V.valuation({ d, a, prices: PRICES, price: 20, today: '2026-02-15' });
  close(v.now.pe, 20 / 1.2, 0.01); close(v.now.cap, 2000 * M); close(v.now.ev, 2200 * M); close(v.now.evebitda, 8.8, 0.01); close(v.now.fcfy, 6, 0.01);
  assert.ok(v.hist.pe.q25 <= v.hist.pe.median && v.hist.pe.median <= v.hist.pe.q75);
  assert.equal(v.lead, 'pe');
  // adjusted results reach back far enough here, so the whole line uses them
  assert.equal(v.basis, 'bereinigt'); close(at(v, '2025-01').pe, price('2025-01') / 1.2, 0.01);

  // without them the reported ones count all along, each from the day it was published
  const plain = answer(); plain.Earnings.History = {};
  const d2 = C.assemble([C.fromEodhd(plain)], {}), a2 = C.analyse(d2, { splits: [] }), v2 = V.valuation({ d: d2, a: a2, prices: PRICES, price: 20, today: '2026-02-15' });
  assert.equal(v2.basis, 'ausgewiesen');
  const upTo = (month) => a2.ttm.find((r) => r.known <= PRICES.find((p) => p[0].startsWith(month))[0]);
  assert.equal(upTo('2025-01').end, '2024-09-30', 'at the end of January the results of the year are not out yet');
  assert.equal(upTo('2025-03').end, '2024-12-31');
  for (const month of ['2025-01', '2025-03', '2025-09']) close(at(v2, month).pe, price(month) / upTo(month).eps, 0.01, month);
});

test('valuation: reverse calculation and scenarios can be followed by hand', () => {
  const d = dossier(), a = C.analyse(d, { splits: [] }), v = V.valuation({ d, a, prices: PRICES, price: 20, today: '2026-02-15' });
  const r = V.reverseDcf(v, d, a);
  assert.ok(Number.isFinite(r.growth));
  // the value at the implied growth is the price again
  const value = (g) => { let f = a.now.revenue * (r.margin / 100), sum = 0; const q = 1 + r.rate / 100; for (let t = 1; t <= 10; t++) { f *= 1 + g / 100; sum += f / q ** t; } return (sum + (f * (1 + r.terminal / 100)) / ((r.rate - r.terminal) / 100) / q ** 10 - (v.now.ev - v.now.cap)) / a.now.shares; };
  close(value(r.growth), 20, 0.3, 'implied growth gives the price back');
  const lower = V.reverseDcf(v, d, a, { rate: 7 }).growth;
  assert.ok(lower < r.growth, 'whoever is content with less needs less growth');

  const set = { bear: { growth: 0, margin: 10, pe: 10, shares: 0 }, base: { growth: 10, margin: 12, pe: 15, shares: 0 }, bull: { growth: 15, margin: 14, pe: 18, shares: -1 } };
  const s = V.scenarios(v, d, a, set);
  close(s.list[0].price, (1000 * 0.1) / 100 * 10); // 1 € per share at 10 times earnings
  close(s.list[1].price, ((1000 * 1.1 ** 5 * 0.12) / 100) * 15, 1e-6);
  close(s.list[1].perYear, ((s.list[1].price / 20) ** 0.2 - 1) * 100);
  close(s.expected, s.list[0].price * 0.25 + s.list[1].price * 0.5 + s.list[2].price * 0.25, 1e-6);
  const w = V.scenarios(v, d, a, set, { weights: { bear: 100, base: 0, bull: 0 } });
  close(w.expected, s.list[0].price);
  assert.equal(V.cleanScenarios({ bear: { growth: 'x' } }), null, 'incomplete input is not taken');
});

test('valuation: suggested scenarios do not count the running year twice', () => {
  const j = answer();
  // three quarters of the year with the big step are already in the last twelve months
  j.Earnings.Trend = { Annual: { '2026-12-31': { date: '2026-12-31', period: '0y', type: 'yearly', earningsEstimateAvg: '1.25', revenueEstimateAvg: String(1030 * M), revenueEstimateGrowth: '0.60' }, '2027-12-31': { date: '2027-12-31', period: '+1y', type: 'yearly', earningsEstimateAvg: '1.3', revenueEstimateAvg: String(1060 * M), revenueEstimateGrowth: '0.03' } } };
  const d = C.assemble([C.fromEodhd(j)], {}), a = C.analyse(d, { splits: [] }), v = V.valuation({ d, a, prices: PRICES, price: 20, today: '2026-02-15' });
  const s = V.scenarioDefaults(v, d, a);
  assert.ok(s.base.growth < 8, `growth from today's twelve months, not the 60 % of the year: ${s.base.growth}`);
  assert.ok(s.bear.growth < s.base.growth && s.base.growth < s.bull.growth);
  assert.ok(s.bear.pe < s.base.pe && s.base.pe < s.bull.pe && s.bear.margin < s.base.margin && s.base.margin <= s.bull.margin);
});

test('rules: fixed thresholds, own criteria, then against now', () => {
  const d = dossier(), a = C.analyse(d, { splits: [] }), v = V.valuation({ d, a, prices: PRICES, price: 20, today: '2026-02-15' });
  const c = { d, a, v, dcf: V.reverseDcf(v, d, a), scen: null };
  const f = Q.flat(c);
  close(f.operatingMargin, 20, 1e-3); close(f.leverage, 0.8, 1e-3); close(f.dilution, 0, 1e-3); close(f.acquired, 0, 1e-3);
  const ch = Q.check(c), item = (id) => ch.sections.flatMap((s) => s.items).find((x) => x.id === id);
  assert.equal(item('rev5').status, 'good'); assert.equal(item('op').status, 'good'); assert.equal(item('lev').status, 'good'); assert.equal(item('roic').status, 'good'); assert.equal(item('capex').status, 'good');
  assert.equal(ch.good + ch.counts.neutral + ch.counts.warn + ch.counts.bad, ch.total);
  const crit = Q.criteria(f, [{ figure: 'roic', op: '>=', value: 12 }, { figure: 'leverage', op: '<=', value: 0.5 }, { figure: 'interestCover', op: '>=', value: 5 }]);
  assert.deepEqual([crit.pass, crit.known, crit.total], [2, 3, 3]);
  assert.equal(Q.cleanCriteria([{ figure: 'gibtsnicht', op: '>=', value: 1 }, { figure: 'roic', op: '>=', value: '7' }]).length, 1);
  const snap = Q.snapshot(f, { currency: 'EUR', quote: 'EUR', day: '2026-02-15' });
  const rows = Q.compareSnapshots({ ...snap, m: { ...snap.m, roic: 15, pe: 30 } }, f);
  assert.equal(rows.find((r) => r.id === 'roic').better, true); assert.equal(rows.find((r) => r.id === 'pe').better, true, 'a lower multiple is better');
  assert.equal(Q.show('revenue', 1.5e9, { currency: 'EUR' }), '1,50 Mrd. €'); assert.equal(Q.show('revenueGrowth', 5), '+5,0 %');
  const meta = Q.figureMeta(); assert.ok(Object.values(meta).every((m) => m.label && m.short && m.unit));
  const p = Q.fscore(d, a); assert.equal(p.max, 9); assert.ok(p.score >= 4 && p.score <= 9);
});

test('SEC: quarters from cumulative reports, only US-GAAP facts in dollars', () => {
  const unit = (list) => ({ units: { USD: list } });
  const f = (start, end, val, form, filed, fp, fy) => ({ start, end, val, form, filed, fp, fy, accn: form + end });
  const flow = (k) => unit([
    f('2024-01-01', '2024-03-31', 100 * k, '10-Q', '2024-05-01', 'Q1', 2024), f('2024-01-01', '2024-06-30', 220 * k, '10-Q', '2024-08-01', 'Q2', 2024), f('2024-04-01', '2024-06-30', 120 * k, '10-Q', '2024-08-01', 'Q2', 2024),
    f('2024-01-01', '2024-09-30', 350 * k, '10-Q', '2024-11-01', 'Q3', 2024), f('2024-01-01', '2024-12-31', 500 * k, '10-K', '2025-02-10', 'FY', 2024), f('2023-01-01', '2023-12-31', 400 * k, '10-K', '2024-02-10', 'FY', 2023),
  ]);
  const at = (end, val, filed, form = '10-K') => ({ end, val, filed, form, fp: 'FY', fy: Number(end.slice(0, 4)), accn: form + end });
  const j = { entityName: 'Example Inc.', cik: 1, facts: { 'us-gaap': { RevenueFromContractWithCustomerExcludingAssessedTax: flow(1), NetIncomeLoss: flow(0.1), NetCashProvidedByUsedInOperatingActivities: flow(0.2), Assets: unit([at('2024-12-31', 900, '2025-02-10'), at('2023-12-31', 800, '2024-02-10')]), StockholdersEquity: unit([at('2024-12-31', 500, '2025-02-10'), at('2023-12-31', 450, '2024-02-10')]) } } };
  const p = S.fromCompanyFacts(j);
  assert.equal(p.source, 'SEC');
  assert.deepEqual(p.annual.slice(0, 2).map((r) => [r.end, r.revenue]), [['2024-12-31', 500], ['2023-12-31', 400]]);
  const q = Object.fromEntries(p.quarterly.map((r) => [r.end, r.revenue]));
  assert.equal(q['2024-03-31'], 100); assert.equal(q['2024-06-30'], 120); assert.equal(q['2024-09-30'], 130, 'nine months less six'); assert.equal(q['2024-12-31'], 150, 'year less nine months');
});

test('EODHD: symbols, documented answers, limits of the plan', async () => {
  assert.equal(E.codeOf('NVDA'), 'NVDA.US'); assert.equal(E.codeOf('IFX.DE'), 'IFX.XETRA'); assert.equal(E.codeOf('ASML.AS'), 'ASML.AS'); assert.equal(E.codeOf('SHEL.L'), 'SHEL.LSE');
  assert.equal(E.toYahoo('IFX', 'XETRA'), 'IFX.DE'); assert.equal(E.toYahoo('NVDA', 'NASDAQ'), 'NVDA'); assert.equal(E.toYahoo('X', 'NIRGENDS'), null);
  assert.deepEqual(E.liveOf('NVDA'), { feed: 'us', symbol: 'NVDA' }); assert.deepEqual(E.liveOf('SAP.DE'), { feed: 'eu', symbol: 'SAP.XETRA' }); assert.deepEqual(E.liveOf('EURUSD=X'), { feed: 'forex', symbol: 'EURUSD' }); assert.equal(E.liveOf('BTC-EUR').feed, 'crypto');

  const answers = (body) => { const urls = []; const call = async (u) => { urls.push(u); return typeof body === 'function' ? body(u) : body; }; return [call, urls]; };
  const form4 = { data: [{ filed_at: '2026-05-29', footnotes: [{ text: 'Sold under a Rule 10b5-1 trading plan.' }], non_derivative: [
    { reporting_owner_name: 'MUSTER ERIKA K', is_director: true, officer_title: null, transaction_date: '2026-05-27T00:00:00+00:00', transaction_code: 'S', shares_amount: 100, price_per_share: 10, total_value: 1000 },
    { reporting_owner_name: 'MUSTER ERIKA K', is_director: true, officer_title: null, transaction_date: '2026-05-27T00:00:00+00:00', transaction_code: 'S', shares_amount: 50, price_per_share: 12, total_value: 600 },
    { reporting_owner_name: 'MUSTER ERIKA K', transaction_date: '2026-05-27T00:00:00+00:00', transaction_code: 'F', shares_amount: 9999, price_per_share: 10 }] }] };
  assert.deepEqual(E.parseForm4(form4), [{ day: '2026-05-27', filed: '2026-05-29', name: 'Erika K Muster', role: 'Aufsichtsrat', buy: false, shares: 150, value: 1600, plan: true }], 'tax withholding (F) is no sale on the market');

  const [q, urls] = answers([{ code: 'NVDA.US', close: 172.4, previousClose: 170, timestamp: 1798000000 }]);
  assert.equal((await E.quotes(['NVDA.US'], q))['NVDA.US'].price, 172.4);
  assert.ok(!/api_token/.test(urls.join()), 'the key is added by the engine, never by the caller');
  // the next page of the yield curve can carry a key in its link: it is removed
  const seen = [];
  await E.yields(2026, false, async (u) => { seen.push(u); return seen.length === 1 ? { data: [{ date: '2026-01-02', tenor: '10Y', rate: 4.1 }], links: { next: 'https://eodhd.com/api/ust/yield-rates?page%5Boffset%5D=1&api_token=geheim' } } : { data: [{ date: '2026-01-02', tenor: '2Y', rate: 3.4 }], links: {} }; });
  assert.equal(seen.length, 2); assert.ok(!seen[1].includes('geheim'));
  const etf = E.parseEtf({ General: { Name: 'Weltfonds' }, ETF_Data: { NetExpenseRatio: '0.0020', World_Regions: { 'North America': { 'Equity_%': '70.1' } }, Sector_Weights: { Technology: { 'Equity_%': '25.5' } }, Holdings: { 'A.US': { Code: 'A', Exchange: 'US', Name: 'Alpha', 'Assets_%': 5.1 }, 'B.US': { Code: 'B', Exchange: 'US', Name: 'Beta', 'Assets_%': 4 } } } });
  close(etf.cost, 0.2); assert.equal(etf.holdings[0].name, 'Alpha');
});
