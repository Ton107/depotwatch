'use strict';
/**
 * Offline stand-ins for the market-data services. Prices are made up (seeded random walks),
 * so tests and the browser demo run without network access. Never used in the real app.
 */
const { pool } = require('../services/http');
const { PHASES } = require('../core/phases');
const fakeEodhd = require('./fake-eodhd');
const E = require('../services/eodhd');
const { FakeSocket, stream } = require('./fake-live');

function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 1e6) / 1e6;
  };
}

const UNIVERSE = {
  IE00B4L5Y983: { symbol: 'EUNL.DE', name: 'iShares Core MSCI World UCITS ETF', price: 118.6, cur: 'EUR', ex: 'GER', type: 'ETF', vol: 0.0153, beta: 1.0 },
  US67066G1040: { symbol: 'NVDA', name: 'NVIDIA Corporation', price: 172.4, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.0545, beta: 1.7 },
  DE0007164600: { symbol: 'SAP.DE', name: 'SAP SE', price: 241.3, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.0273, beta: 1.05 },
  DE0008404005: { symbol: 'ALV.DE', name: 'Allianz SE', price: 368.9, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.0207, beta: 0.85 },
  US02079K3059: { symbol: 'GOOGL', name: 'Alphabet Inc.', price: 291.2, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.0327, beta: 1.15 },
  DE000SHL1006: { symbol: 'SHL.DE', name: 'Siemens Healthineers AG', price: 44.1, cur: 'EUR', ex: 'GER', type: 'EQUITY', vol: 0.0284, beta: 0.75 },
  US0378331005: { symbol: 'AAPL', name: 'Apple Inc.', price: 228.5, cur: 'USD', ex: 'NMS', type: 'EQUITY', vol: 0.0295, beta: 1.1 },
};
const EXTRA = {
  'BTC-EUR': { name: 'Bitcoin EUR', price: 81500, cur: 'EUR', vol: 0.0499, beta: 1.3 },
  'EURUSD=X': { name: 'EUR/USD', price: 1.165, cur: 'USD', vol: 0.0076, beta: 0 },
  'EURHKD=X': { name: 'EUR/HKD', price: 9.07, cur: 'HKD', vol: 0.0076, beta: 0 },
  'ASML.AS': { name: 'ASML Holding N.V.', price: 842.0, cur: 'EUR', vol: 0.0382, beta: 1.4 },
  'MSFT': { name: 'Microsoft Corporation', price: 498.0, cur: 'USD', vol: 0.0262, beta: 1.05 },
};
const BY_SYMBOL = Object.fromEntries([
  ...Object.values(UNIVERSE).map((u) => [u.symbol, u]),
  ...Object.entries(EXTRA).map(([s, u]) => [s, { symbol: s, ...u }]),
]);
for (const [code, f] of Object.entries(fakeEodhd.FIRMS)) if (f.price) BY_SYMBOL[code.replace('.US', '')] = { symbol: code.replace('.US', ''), name: f.name, price: f.price, cur: f.cur, type: 'EQUITY', vol: 0.03, beta: 1.1 };
Object.assign(BY_SYMBOL, {
  '^VIX': { symbol: '^VIX', name: 'VIX', price: 17.4, cur: 'USD', vol: 0.09, beta: -2 }, 'GC=F': { symbol: 'GC=F', name: 'Gold', price: 3890, cur: 'USD', vol: 0.016, beta: 0 }, 'BZ=F': { symbol: 'BZ=F', name: 'Brent', price: 66.2, cur: 'USD', vol: 0.03, beta: 0.3 },
  '^TNX': { symbol: '^TNX', name: 'US 10Y', price: 4.12, cur: 'USD', vol: 0.02, beta: 0 }, '^TYX': { symbol: '^TYX', name: 'US 30Y', price: 4.79, cur: 'USD', vol: 0.016, beta: 0 },
});
const info = (s) => BY_SYMBOL[s] || { symbol: s, name: s, price: 50, cur: 'EUR', vol: 0.027, beta: 1 };

/** One market move per day that all stocks share, so beta and correlation look like real data. */
const MARKET_VOL = 0.0153;
const marketShock = (day) => (SPECIAL[day] !== undefined ? SPECIAL[day] / MARKET_VOL : (seeded('market:' + day)() - 0.5) * 2);

/** Two memorable market days for the demo: a sell-off on an inflation release and a rally on a Fed decision. */
const SPECIAL = (() => {
  const pick = (dom, monthsAgo) => {
    const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - monthsAgo); d.setUTCDate(dom);
    return new Date(weekday(d.getTime() + 13.5 * 3600e3)).toISOString().slice(0, 10);
  };
  return { [pick(15, 7)]: -0.034, [pick(30, 4)]: 0.026 };
})();

/** Rough index moves of the real market phases, so the demo charts have something to explain. */
const PHASE_MOVE = {
  '2020-02-19': -0.33, '2020-03-23': 0.3, '2022-01-03': -0.2, '2023-03-08': -0.05, '2023-07-31': -0.09, '2024-07-16': -0.08,
  '2025-01-24': -0.015, '2025-02-19': -0.18, '2025-04-08': 0.15, '2025-10-09': -0.027, '2025-10-29': -0.05, '2026-01-16': -0.021,
  '2026-02-27': -0.085, '2026-03-30': 0.1, '2026-06-22': -0.045, '2026-07-29': 0.04, '2026-10-06': -0.11, '2026-11-20': 0.06, '2026-12-01': -0.065, '2026-12-15': 0.055,
};
const PHASE_DAYS = {};
for (const p of PHASES) {
  if (!PHASE_MOVE[p.from]) continue;
  const list = [];
  for (let t = Date.parse(p.from) + 864e5; t <= Date.parse(p.to); t += 864e5) if (new Date(t).getUTCDay() % 6) list.push(new Date(t).toISOString().slice(0, 10));
  for (const d of list) PHASE_DAYS[d] = PHASE_MOVE[p.from] / list.length;
}

/** Day of the latest (made-up) quarterly results per stock, and the price jump that day. */
const earnCode = (s) => String(s).split(':').pop().split('.')[0].split('-')[0];
function fakeLastEarnings(code) {
  const recent = /ALV|SHL/.test(code);
  const days = recent ? 3 : 40 + Math.floor(seeded(code + ':last')() * 40);
  const noon = new Date(); noon.setUTCHours(12, 0, 0, 0);
  return Math.floor(weekday(noon.getTime() - days * 864e5, true) / 1000);
}
const EARN_STOCKS = /^(NVDA|GOOGL|ALV|SHL|SAP|AAPL|MSFT|ASML)$/;
function earningsJump(symbol, day) {
  const code = earnCode(symbol);
  if (!EARN_STOCKS.test(code)) return 0;
  if (new Date(fakeLastEarnings(code) * 1000).toISOString().slice(0, 10) !== day) return 0;
  const r = seeded(code + ':jump')();
  return (r < 0.5 ? -1 : 1) * (0.06 + r * 0.06);
}

/** Daily closes ending at the instrument's reference price today. */
function dailySeries(symbol, fromDay) {
  const u = info(symbol);
  const rnd = seeded(symbol + ':daily');
  const days = [];
  const start = Date.parse(fromDay + 'T00:00:00Z');
  const crypto = /-EUR$|-USD$/.test(symbol);
  for (let t = start; t <= Date.now(); t += 864e5) {
    const wd = new Date(t).getUTCDay();
    if (!crypto && (wd === 0 || wd === 6)) continue;
    // a session that has not opened yet has no price
    if (hoursOf(symbol, new Date(t).toISOString().slice(0, 10))[0] >= Date.now()) continue;
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  // walk backwards from today's price so the series ends where quotes are
  const out = new Array(days.length);
  let p = u.price;
  const drift = 0.0004;
  for (let i = days.length - 1; i >= 0; i--) {
    out[i] = [days[i], Math.round(p * 1000) / 1000];
    const beta = u.beta ?? 1;
    const wd = new Date(days[i] + 'T00:00:00Z').getUTCDay();
    const common = wd === 0 || wd === 6 ? 0 : beta * (MARKET_VOL * marketShock(days[i]) + (PHASE_DAYS[days[i]] || 0));
    const own = Math.sqrt(Math.max(0, u.vol * u.vol - beta * beta * MARKET_VOL * MARKET_VOL));
    const shock = common + (rnd() - 0.5) * 2 * own + earningsJump(symbol, days[i]);
    p = p / (1 + drift + shock);
  }
  return anchored(symbol, out);
}

/**
 * Prices of the invented companies follow their invented earnings over the years: older closes are
 * pulled towards earnings times a wandering multiple, the last 13 months stay as they are.
 */
const nodes = new Map();
function anchored(symbol, rows) {
  const code = E.codeOf(symbol), f = code && fakeEodhd.FIRMS[code];
  if (!f || rows.length < 300) return rows;
  if (!nodes.has(code)) {
    const j = fakeEodhd.fundamentals(code), r = seeded(code + ':pe');
    nodes.set(code, Object.values(j.Financials.Income_Statement.yearly).slice(1).map((y) => { const sh = Number(j.Financials.Balance_Sheet.yearly[y.date].commonStockSharesOutstanding); return [Date.parse(y.date) + 60 * 864e5, (Number(y.netIncome) / sh) * f.pe * (0.72 + r() * 0.75)]; }).filter(([, v]) => v > 0));
  }
  const close = (t) => { const d = new Date(t).toISOString().slice(0, 10); let v; for (const [day, c] of rows) { if (day > d) break; v = c; } return v; };
  const cut = Date.now() - 400 * 864e5;
  const fix = [[cut, 0], ...nodes.get(code).filter(([t]) => t < cut - 60 * 864e5).map(([t, v]) => { const c = close(t); return c ? [t, Math.log(v / c)] : null; }).filter(Boolean)];
  return rows.map(([day, c]) => {
    const t = Date.parse(day);
    if (t >= cut) return [day, c];
    let k = 0;
    while (k < fix.length - 1 && fix[k + 1][0] > t) k++;
    const a = fix[k], b = fix[k + 1];
    const m = b ? a[1] + (b[1] - a[1]) * ((a[0] - t) / (a[0] - b[0])) : a[1];
    return [day, Math.round(c * Math.exp(m) * 1000) / 1000];
  });
}

const roundClock = (symbol) => /=X$|-EUR$|-USD$/.test(symbol);
/** Opening and close of a day: Xetra 9:00 to 17:30, New York 15:30 to 22:00 local time, the rest a full UTC day. */
function hoursOf(symbol, day) {
  if (roundClock(symbol)) { const t = Date.parse(day + 'T00:00:00Z'); return [t, t + 864e5]; }
  const [h1, m1, h2, m2] = /\./.test(symbol) ? [9, 0, 17, 30] : [15, 30, 22, 0];
  const [y, mo, d] = day.split('-').map(Number);
  return [new Date(y, mo - 1, d, h1, m1).getTime(), new Date(y, mo - 1, d, h2, m2).getTime()];
}

/** Candles of the last trading days; each day walks from the previous close to its own. */
function intraday(symbol, range, interval = '5m') {
  const u = info(symbol);
  const now = Date.now();
  const step = (parseInt(interval, 10) || 5) * 60e3;
  const days = { '1d': 1, '5d': 5, '1mo': roundClock(symbol) ? 30 : 22 }[range] || 1;
  const rows = dailySeries(symbol, new Date(now - 50 * 864e5).toISOString().slice(0, 10)).slice(-days - 1);
  const points = [];
  let time = now;
  for (let r = 1; r < rows.length; r++) {
    const [day, close] = rows[r];
    const prev = rows[r - 1][1];
    const [open, shut] = hoursOf(symbol, day);
    const end = Math.min(shut, now);
    const n = Math.max(1, Math.floor((end - open) / step));
    const rnd = seeded(`${symbol}:${day}`);
    const walk = [0];
    for (let i = 1; i <= n; i++) walk.push(walk[i - 1] + (rnd() - 0.5) * u.vol / Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / n;
      const v = (prev + (close - prev) * f) * (1 + walk[i + 1] - f * walk[n]);
      points.push([open + i * step, Math.round(v * 1000) / 1000]);
    }
    time = end;
  }
  return { symbol, currency: u.cur, exchange: u.ex || '', name: u.name, type: u.type || '', price: u.price, prevClose: rows[0]?.[1] || u.price, time, gmtoffset: 0, points };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const splitCode = (code) => { const k = String(code).lastIndexOf('.'); return [code.slice(0, k), code.slice(k + 1)]; };

/** Daily bars around the invented closes. */
function fakeBars(symbol, from) {
  const vol = info(symbol).vol || 0.02;
  return dailySeries(symbol, from || '2016-01-01').map(([day, c], i, a) => {
    const r = seeded(symbol + day), o = i ? a[i - 1][1] * (1 + (r() - 0.5) * vol * 0.4) : c;
    return { t: Date.parse(day + 'T00:00:00Z'), o, h: Math.max(o, c) * (1 + r() * vol * 0.35), l: Math.min(o, c) * (1 - r() * vol * 0.35), c, v: Math.round(2e6 * (0.5 + r()) * (1 + Math.abs(c / o - 1) * 25)) };
  });
}
/** Short bars from the invented intraday line. */
function shortBars(symbol, interval) {
  const step = interval === '1h' ? 3600e3 : interval === '5m' ? 300e3 : 60e3;
  const pts = intraday(symbol, interval === '1m' ? '1d' : interval === '5m' ? '5d' : '1mo', interval === '1m' ? '1m' : '5m').points;
  const out = [];
  for (const [t, v] of pts) { const k = Math.floor(t / step) * step, l = out[out.length - 1]; if (l && l.t === k) { l.h = Math.max(l.h, v); l.l = Math.min(l.l, v); l.c = v; l.v += 900; } else out.push({ t: k, o: l ? l.c : v, h: Math.max(l ? l.c : v, v), l: Math.min(l ? l.c : v, v), c: v, v: 900 }); }
  return out;
}

const rowsBack = (j, part, period, n) => Object.values(j.Financials[part][period]).sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);
const YAHOO_ACCOUNTS = {
  TotalRevenue: ['Income_Statement', 'totalRevenue'], GrossProfit: ['Income_Statement', 'grossProfit'], OperatingIncome: ['Income_Statement', 'operatingIncome'], EBITDA: ['Income_Statement', 'ebitda'], NetIncome: ['Income_Statement', 'netIncome'], PretaxIncome: ['Income_Statement', 'incomeBeforeTax'], TaxProvision: ['Income_Statement', 'incomeTaxExpense'],
  OperatingCashFlow: ['Cash_Flow', 'totalCashFromOperatingActivities'], CapitalExpenditure: ['Cash_Flow', 'capitalExpenditures'], CashCashEquivalentsAndShortTermInvestments: ['Balance_Sheet', 'cashAndShortTermInvestments'], TotalDebt: ['Balance_Sheet', 'shortLongTermDebtTotal'], StockholdersEquity: ['Balance_Sheet', 'totalStockholderEquity'], TotalAssets: ['Balance_Sheet', 'totalAssets'], OrdinarySharesNumber: ['Balance_Sheet', 'commonStockSharesOutstanding'],
};
/** The same accounts as tagged figures of the US securities regulator. */
const SEC_FACTS = {
  RevenueFromContractWithCustomerExcludingAssessedTax: ['Income_Statement', 'totalRevenue'], GrossProfit: ['Income_Statement', 'grossProfit'], OperatingIncomeLoss: ['Income_Statement', 'operatingIncome'], NetIncomeLoss: ['Income_Statement', 'netIncome'],
  NetCashProvidedByUsedInOperatingActivities: ['Cash_Flow', 'totalCashFromOperatingActivities'], PaymentsToAcquirePropertyPlantAndEquipment: ['Cash_Flow', 'capitalExpenditures'],
  Assets: ['Balance_Sheet', 'totalAssets'], StockholdersEquity: ['Balance_Sheet', 'totalStockholderEquity'], CashAndCashEquivalentsAtCarryingValue: ['Balance_Sheet', 'cashAndShortTermInvestments'], LongTermDebt: ['Balance_Sheet', 'shortLongTermDebtTotal'],
};
const sec = {
  async facts(ticker) {
    await sleep(2);
    const j = fakeEodhd.fundamentals(`${ticker}.US`);
    if (!j) throw new Error('kein US-Berichtspflichtiger');
    const start = (end, months) => new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - months, 1)).toISOString().slice(0, 10);
    const list = (part, k, period, form, months) => rowsBack(j, part, period, 40).filter((x) => x[k]).map((x) => ({ end: x.date, ...(part === 'Balance_Sheet' ? {} : { start: start(x.date, months) }), val: Number(x[k]), form, filed: x.filing_date, fy: Number(x.date.slice(0, 4)), fp: form === '10-K' ? 'FY' : 'Q1', accn: form + x.date }));
    const facts = Object.fromEntries(Object.entries(SEC_FACTS).map(([tag, [part, k]]) => [tag, { units: { USD: [...list(part, k, 'yearly', '10-K', 12), ...list(part, k, 'quarterly', '10-Q', 3)] } }]));
    const shares = (period, form, months) => rowsBack(j, 'Balance_Sheet', period, 40).map((x) => ({ start: start(x.date, months), end: x.date, val: Number(x.commonStockSharesOutstanding), form, filed: x.filing_date, fy: Number(x.date.slice(0, 4)), fp: form === '10-K' ? 'FY' : 'Q1', accn: form + x.date }));
    facts.WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: [...shares('yearly', '10-K', 12), ...shares('quarterly', '10-Q', 3)] } };
    return { cik: 1, entityName: j.General.Name, facts: { 'us-gaap': facts } };
  },
};

const yahoo = {
  async bars(symbol, { from, interval = '1d' } = {}) { await sleep(2); return { currency: info(symbol).cur, bars: interval === '1d' ? fakeBars(symbol, from) : shortBars(symbol, interval) }; },
  async search(q) {
    await sleep(2);
    const hit = UNIVERSE[q] || Object.values(UNIVERSE).find((u) => u.name.toLowerCase().includes(String(q).toLowerCase())) || (BY_SYMBOL[String(q).toUpperCase()] ? { symbol: String(q).toUpperCase(), ...info(String(q).toUpperCase()) } : null);
    return hit ? [{ symbol: hit.symbol, name: hit.name, exchange: hit.ex || 'GER', exchangeName: hit.ex || '', quoteType: hit.type || 'EQUITY' }] : [];
  },
  async chart(symbol, range = '1d', interval = '5m') { await sleep(2); return intraday(symbol, range, interval); },
  async daily(symbol, fromDay) { await sleep(2); return { currency: info(symbol).cur, series: dailySeries(symbol, fromDay), splits: [] }; },
  /** Yahoo's time series of the same invented accounts: four years, five quarters. */
  async accounts(symbol) {
    await sleep(2);
    const j = fakeEodhd.fundamentals(E.codeOf(symbol) || '');
    if (!j) return [null, null];
    const one = (kind, period, n) => ({ timeseries: { result: Object.entries(YAHOO_ACCOUNTS).map(([type, [part, k]]) => ({ meta: { type: [kind + type] }, [kind + type]: rowsBack(j, part, period, n).filter((x) => x[k]).map((x) => ({ asOfDate: x.date, currencyCode: j.General.CurrencyCode, reportedValue: { raw: Number(x[k]) } })) })) } });
    return [one('annual', 'yearly', 4), one('quarterly', 'quarterly', 5)];
  },
  async nextEarnings(symbol) { const r = seeded(symbol + 'e')(); return Date.now() + Math.floor(10 + r * 70) * 864e5; },
  async profile(symbol) {
    await sleep(2);
    return { website: '', family: /EUNL|SXR8|VWCE/.test(symbol) ? 'iShares' : '', longName: '' };
  },
  /** Yahoo's summary of a company, from the same invented accounts. */
  async fundamentals(symbol) {
    await sleep(2);
    const j = fakeEodhd.fundamentals(E.codeOf(symbol) || '');
    if (!j) return null;
    const G = j.General, H = j.Highlights, raw = (v) => ({ raw: Number(v) });
    const sec = (day) => Math.floor(Date.parse(day) / 1000);
    const T = j.Earnings.Trend, plan = [['0q', Object.values(T.Quarterly)[0]], ['0y', Object.values(T.Annual)[0]], ['+1y', Object.values(T.Annual)[1]]];
    return {
      assetProfile: { sector: G.Sector, industry: G.Industry, country: G.CountryName, longBusinessSummary: G.Description, fullTimeEmployees: G.FullTimeEmployees, companyOfficers: [] },
      summaryDetail: { currency: G.CurrencyCode, marketCap: raw(H.MarketCapitalization), trailingPE: raw(H.PERatio), forwardPE: raw(j.Valuation.ForwardPE), beta: raw(1.2) },
      defaultKeyStatistics: { sharesOutstanding: raw(j.SharesStats.SharesOutstanding) },
      financialData: { recommendationKey: 'buy', numberOfAnalystOpinions: raw(38), financialCurrency: G.CurrencyCode, targetMeanPrice: raw(H.WallStreetTargetPrice) },
      earningsHistory: { history: Object.values(j.Earnings.History).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).reverse().map((h) => ({ quarter: raw(sec(h.date)), epsActual: raw(h.epsActual), epsEstimate: raw(h.epsEstimate), surprisePercent: raw(h.epsActual / h.epsEstimate - 1) })) },
      earningsTrend: { trend: plan.filter(([, t]) => t).map(([period, t]) => ({ period, endDate: t.date, earningsEstimate: { avg: raw(t.earningsEstimateAvg), low: raw(t.earningsEstimateLow), high: raw(t.earningsEstimateHigh), growth: raw(t.earningsEstimateGrowth), yearAgoEps: raw(t.earningsEstimateYearAgoEps), numberOfAnalysts: raw(30) }, revenueEstimate: { avg: raw(t.revenueEstimateAvg), growth: raw(t.revenueEstimateGrowth), numberOfAnalysts: raw(28) } })) },
    };
  },
  async earningsInfo(symbol) {
    const r = seeded(symbol + 'e')();
    return { calendarEvents: { earnings: { earningsDate: [{ raw: Math.floor(Date.now() / 1000) + Math.floor(10 + r * 70) * 86400 }], earningsAverage: { raw: 1.1 }, revenueAverage: { raw: 5e9 } } } };
  },
};

/** Moves a made-up date off the weekend: forward to Monday, or back to Friday. */
function weekday(ms, back = false) {
  const wd = new Date(ms).getUTCDay();
  if (wd === 6) return ms + (back ? -1 : 2) * 864e5;
  if (wd === 0) return ms + (back ? -2 : 1) * 864e5;
  return ms;
}

function macroEvents(fromMs, toMs) {
  const list = [
    ['US', 'Core PCE Price Index MoM', 1, 3, '0.2', '0.3', '%'],
    ['US', 'Non Farm Payrolls', 1, 10, '85', '64', 'K'],
    ['US', 'Unemployment Rate', 1, 10, '4.1', '4.1', '%'],
    ['US', 'Core Inflation Rate YoY', 1, 15, '2.9', '3.0', '%'],
    ['US', 'Fed Interest Rate Decision', 1, 30, '3.75', '3.75', '%'],
    ['US', 'ISM Manufacturing PMI', 0, 6, '49.2', '48.7', ''],
    ['US', 'Retail Sales MoM', 0, 17, '0.3', '0.1', '%'],
    ['EU', 'ECB Interest Rate Decision', 1, 24, '2.0', '2.0', '%'],
    ['EU', 'Inflation Rate YoY Flash', 0, 9, '2.1', '2.2', '%'],
    ['DE', 'Ifo Business Climate', 1, 22, '88.1', '87.6', ''],
    ['JP', 'BoJ Interest Rate Decision', 1, 27, '0.75', '0.5', '%'],
    ['CN', 'GDP Growth Rate YoY', 1, 26, '4.6', '4.8', '%'],
  ];
  // every release comes once a month on "its" day of the month (moved off weekends), past ones with an actual value
  const out = [];
  const start = new Date(fromMs); start.setUTCHours(0, 0, 0, 0);
  for (let t = start.getTime(); t <= toMs; t += 864e5) {
    const dom = new Date(t).getUTCDate();
    list.forEach(([country, title, importance, d, forecast, previous, unit], i) => {
      if (d !== dom) return;
      const ms = weekday(t + 13.5 * 3600e3) + (country === 'EU' ? -45 * 60e3 : country === 'JP' ? -10 * 3600e3 : 0);
      if (ms < fromMs || ms > toMs) return;
      const r = seeded(title + t)();
      // rate decisions: mostly unchanged, now and then a quarter point as forecast
      if (/Rate Decision/.test(title)) {
        const move = r < 0.2 ? -0.25 : r > 0.85 ? 0.25 : 0;
        const v = ms < Date.now() ? String(Number(forecast) + move) : undefined;
        out.push({ id: `demo${i}-${t}`, country, title, importance, forecast: v ?? forecast, previous: v ? forecast : previous, unit, actual: v, date: new Date(ms).toISOString() });
        return;
      }
      const actual = ms < Date.now() && forecast !== '' ? String(Math.round((Number(forecast) + (r - 0.5) * Math.abs(Number(forecast) || 1) * 0.2) * 100) / 100) : undefined;
      out.push({ id: `demo${i}-${t}`, country, title, importance, forecast, previous, unit, actual, date: new Date(ms).toISOString() });
    });
  }
  return out;
}

const { TV_DATES, TV_FIGURES } = require('../core/earnings');

/** Made-up earnings dates and figures; one company reported a few days ago. */
function fakeEarnings(ticker, figures) {
  const r = seeded(ticker + ':earn');
  const recent = /ALV|SHL/.test(ticker);
  const next = Math.floor(weekday(Date.now() + Math.floor(recent ? 85 : 20 + r() * 60) * 864e5) / 1000);
  const last = fakeLastEarnings(earnCode(ticker));
  const ff = fakeFund(ticker); // same figures as the fundamentals of the demo
  const eps = ff ? ff.reported ?? ff.earnings_per_share_diluted_fq_h[0] : Math.round((0.6 + r() * 4) * 100) / 100;
  const est = ff?.expected ?? Math.round(eps * (0.9 + r() * 0.16) * 100) / 100;
  const rev = ff ? ff.total_revenue_fq : Math.round((2 + r() * 40) * 1e9);
  const revEst = Math.round(rev * (0.96 + r() * 0.06));
  const out = { earnings_release_next_date: next, earnings_release_date: last };
  if (figures) Object.assign(out, {
    earnings_per_share_forecast_next_fq: Math.round(eps * 1.04 * 100) / 100, revenue_forecast_next_fq: Math.round(rev * 1.03),
    earnings_per_share_fq: eps, earnings_per_share_forecast_fq: est, eps_surprise_percent_fq: ((eps - est) / Math.abs(est)) * 100,
    revenue_fq: rev, revenue_forecast_fq: revEst, revenue_surprise_percent_fq: ((rev - revEst) / revEst) * 100,
    fundamental_currency_code: /^(NASDAQ|NYSE)/.test(ticker) ? 'USD' : 'EUR',
  });
  return out;
}

// invented company figures for the demo (TradingView screener columns)
const FAKE_INDUSTRY = { NVDA: ['Electronic Technology', 'Semiconductors'], GOOGL: ['Technology Services', 'Internet Software/Services'], SAP: ['Technology Services', 'Packaged Software'], ALV: ['Finance', 'Multi-Line Insurance'], SHL: ['Health Technology', 'Medical Specialties'], MSFT: ['Technology Services', 'Packaged Software'], ASML: ['Electronic Technology', 'Electronic Production Equipment'] };
const FIRM_OF = { NVDA: 'NVDA.US', GOOGL: 'GOOGL.US', MSFT: 'MSFT.US', SAP: 'SAP.XETRA', ALV: 'ALV.XETRA', SHL: 'SHL.XETRA', ASML: 'ASML.AS' };
function fakeFund(ticker) {
  const code = ticker.split(':')[1] || ticker;
  const ind = FAKE_INDUSTRY[code];
  if (!ind) return null;
  const r = seeded(ticker + ':fund');
  const same = FIRM_OF[code] && fakeEodhd.FIRMS[FIRM_OF[code]] ? fakeEodhd.fundamentals(FIRM_OF[code]) : null;
  if (same) return fundOf(same, ind, code, r);
  const growthQ = code === 'NVDA' ? 0.12 : 0.02 + r() * 0.03;
  const gm = code === 'ALV' ? null : code === 'NVDA' ? 0.73 : 0.45 + r() * 0.3;
  const nm = code === 'NVDA' ? 0.54 : 0.08 + r() * 0.15;
  const rev = []; let x = (2 + r() * 30) * 1e9;
  for (let i = 0; i < 12; i++) { rev.push(Math.round(x)); x /= 1 + growthQ * (0.7 + r() * 0.6); }
  const gp = gm ? rev.map((v, i) => Math.round(v * (gm - i * 0.004 + (r() - 0.5) * 0.01))) : undefined;
  const ni = rev.map((v, i) => Math.round(v * (nm - i * 0.003 + (r() - 0.5) * 0.01)));
  const shares = 1e9 * (1 + r() * 3);
  const eps = ni.map((v) => Math.round((v / shares) * 100) / 100);
  const ttmNow = rev.slice(0, 4).reduce((a, b) => a + b, 0), ttmPrev = rev.slice(4, 8).reduce((a, b) => a + b, 0);
  const qEnd = new Date(); qEnd.setUTCMonth(Math.floor(qEnd.getUTCMonth() / 3) * 3 - 3, 0);
  return {
    sector: ind[0], industry: ind[1], market_cap_basic: rev[0] * 4 * (5 + r() * 20), fundamental_currency_code: /^(NASDAQ|NYSE)/.test(ticker) ? 'USD' : 'EUR',
    price_earnings_ttm: 15 + r() * 40, price_earnings_forward_fy: 12 + r() * 30, price_revenue_ttm: 2 + r() * 20,
    gross_margin: gm ? gm * 100 : undefined, operating_margin: (nm + 0.06) * 100, after_tax_margin: nm * 100, free_cash_flow_margin_ttm: (nm * 0.9) * 100,
    return_on_equity: 8 + r() * 40, debt_to_equity: 0.1 + r() * 1.2, dividend_yield_recent: code === 'ALV' ? 4.6 : r() * 2,
    total_revenue_yoy_growth_ttm: (ttmNow / ttmPrev - 1) * 100, total_revenue_yoy_growth_fq: (rev[0] / rev[4] - 1) * 100,
    earnings_per_share_diluted_yoy_growth_ttm: (ttmNow / ttmPrev - 1) * 115, earnings_per_share_diluted_yoy_growth_fq: (eps[0] / eps[4] - 1) * 100,
    total_revenue_fq: rev[0], total_revenue_fq_h: rev, gross_profit_fq_h: gp, net_income_fq_h: ni, earnings_per_share_diluted_fq_h: eps,
    fiscal_period_end_fq: Math.floor(qEnd.getTime() / 1000),
    price_target_average: undefined, recommendation_buy: 20 + Math.floor(r() * 20), recommendation_hold: Math.floor(r() * 10), recommendation_sell: Math.floor(r() * 3), recommendation_total: 40,
  };
}
/** The same invented company as screener columns: both sources of the demo tell one story. */
function fundOf(j, ind, code, r) {
  const q = Object.values(j.Financials.Income_Statement.quarterly).slice(0, 12), n = (x) => (x === null || x === undefined ? undefined : Number(x));
  const rev = q.map((x) => n(x.totalRevenue)), ni = q.map((x) => n(x.netIncome)), gp = q.every((x) => x.grossProfit) ? q.map((x) => n(x.grossProfit)) : undefined, op = q.map((x) => n(x.operatingIncome));
  const cf = Object.values(j.Financials.Cash_Flow.quarterly).slice(0, 4).reduce((a, x) => a + (n(x.freeCashFlow) || 0), 0), bs = Object.values(j.Financials.Balance_Sheet.quarterly)[0];
  const eps = ni.map((v, i) => Math.round((v / (n(Object.values(j.Financials.Balance_Sheet.quarterly)[i]?.commonStockSharesOutstanding) || j.SharesStats.SharesOutstanding)) * 100) / 100);
  const sum = (a, from = 0) => a.slice(from, from + 4).reduce((x, y) => x + y, 0), H = j.Highlights, equity = n(bs.totalStockholderEquity), cap = H.MarketCapitalization;
  const last = Object.values(j.Earnings.History)[0] || {};
  return {
    sector: ind[0], industry: ind[1], market_cap_basic: cap, fundamental_currency_code: j.General.CurrencyCode,
    price_earnings_ttm: H.PERatio, price_earnings_forward_fy: j.Valuation.ForwardPE, price_revenue_ttm: j.Valuation.PriceSalesTTM, price_sales_ratio: j.Valuation.PriceSalesTTM,
    gross_margin: gp ? (sum(gp) / sum(rev)) * 100 : undefined, operating_margin: (sum(op) / sum(rev)) * 100, after_tax_margin: (sum(ni) / sum(rev)) * 100, free_cash_flow_margin_ttm: code === 'ALV' ? undefined : (cf / sum(rev)) * 100,
    return_on_equity: (sum(ni) / equity) * 100, debt_to_equity: n(bs.shortLongTermDebtTotal) / equity, dividend_yield_recent: H.DividendYield * 100,
    total_revenue_yoy_growth_ttm: (sum(rev) / sum(rev, 4) - 1) * 100, total_revenue_yoy_growth_fq: (rev[0] / rev[4] - 1) * 100, earnings_per_share_diluted_yoy_growth_ttm: (sum(eps) / sum(eps, 4) - 1) * 100, earnings_per_share_diluted_yoy_growth_fq: (eps[0] / eps[4] - 1) * 100,
    total_revenue_fq: rev[0], total_revenue_fq_h: rev, gross_profit_fq_h: gp, net_income_fq_h: ni, earnings_per_share_diluted_fq_h: eps, reported: last.epsActual, expected: last.epsEstimate,
    fiscal_period_end_fq: Math.floor(Date.parse(q[0].date) / 1000),
    price_target_average: undefined, recommendation_buy: 20 + Math.floor(r() * 20), recommendation_hold: Math.floor(r() * 10), recommendation_sell: Math.floor(r() * 3), recommendation_total: 40,
  };
}
function fakePeers(industry) {
  const r = seeded(industry + ':peers');
  return Array.from({ length: 30 }, (_, i) => ({
    ticker: 'NYSE:P' + i, name: 'Vergleichswert ' + (i + 1), market_cap_basic: 1e12 / (i + 1),
    gross_margin: /Insurance/.test(industry) ? undefined : 30 + r() * 35, operating_margin: 8 + r() * 22, after_tax_margin: 5 + r() * 18, free_cash_flow_margin_ttm: 4 + r() * 18,
    return_on_equity: 6 + r() * 22, debt_to_equity: 0.2 + r() * 1.3, total_revenue_yoy_growth_ttm: -2 + r() * 18, earnings_per_share_diluted_yoy_growth_ttm: -10 + r() * 35,
    price_earnings_ttm: 12 + r() * 30, price_earnings_forward_fy: 10 + r() * 24, price_sales_ratio: 1 + r() * 8, dividend_yield_recent: r() * 3,
  }));
}

const tradingview = {
  async scan(tickers, columns) {
    await sleep(2);
    const data = {};
    for (const t of tickers) { const f = fakeFund(t); if (f) data[t] = Object.fromEntries(columns.map((c) => [c, f[c]])); }
    return { data, valid: columns };
  },
  async screen({ filter = [], columns }) {
    await sleep(2);
    const ind = filter.find((f) => f.left === 'industry' || f.left === 'sector')?.right || '';
    return fakePeers(ind).map((row) => ({ ticker: row.ticker, ...Object.fromEntries(columns.map((c) => [c, row[c]])) }));
  },
  async economicCalendar(fromMs, toMs) { await sleep(2); return macroEvents(fromMs, toMs); },
  async earnings(tickers, { figures = true } = {}) {
    await sleep(2);
    const data = {};
    for (const t of tickers) if (!/^(NYSE|AMEX):/.test(t) && !/EUNL|BTC/.test(t)) data[t] = fakeEarnings(t, figures);
    return { data, columns: figures ? [...TV_DATES, ...TV_FIGURES] : TV_DATES };
  },
  async nextEarnings(symbols) {
    const out = {};
    for (const s of symbols) if (!/^(NYSE|AMEX):/.test(s)) out[s] = Date.now() + Math.floor(8 + seeded(s)() * 80) * 864e5;
    return out;
  },
};

const HEADLINES = {
  NVIDIA: ['Nvidia: Analyst hebt Kursziel auf 220 Dollar - Finanzen.net', 'Nvidia-Aktie legt nach Rally im Chipsektor zu - Handelsblatt', 'Nvidia stellt neue Rechenzentrums-Chips vor - Heise'],
  Allianz: ['Allianz hebt Dividende an und kündigt Aktienrückkauf an - Reuters', 'Versicherer im DAX gefragt - Börse Online'],
  SAP: ['SAP: Neue Cloud-Partnerschaft mit Großkunden - Handelsblatt'],
  'Alphabet (A)': ['Alphabet: US-Gericht ordnet Zerschlagung des Werbegeschäfts an - Reuters', 'Google-Aktie fällt nach Urteil - Finanzen.net'],
  'Siemens Healthineers': ['Siemens Healthineers bestätigt Jahresausblick - Handelsblatt', 'Berichte: Siemens Healthineers prüft Kapitalerhöhung - Bloomberg'],
  Bitcoin: ['Bitcoin schwankt nach Fed-Sitzung - Cointelegraph'],
  'Core MSCI World USD (Acc)': ['Weltaktien: MSCI World erreicht Rekordhoch - ETF-Magazin'],
};

const news = {
  async headlines(name, opts = {}) {
    await sleep(2);
    if (opts.from) {
      const known = PHASES.find((p) => p.from <= opts.to && p.to >= opts.from);
      return ['Handelsblatt', 'Finanzen.net', 'Reuters', 'Börse Online'].map((source, i) => ({ title: `Börse: ${known ? known.title : 'Anleger werden vorsichtig'}, ${['Kurse geben nach', 'was Anleger wissen sollten', 'Märkte unter Druck', 'der Überblick'][i]} - ${source}`, url: 'https://example.com/news/phase' + i, date: opts.to + 'T1' + i + ':00:00Z', source }));
    }
    if (opts.day) {
      const short = String(name).split(' ')[0];
      return [
        { title: `${short}: Anleger reagieren auf neue Zahlen und Ausblick - Finanzen.net`, url: 'https://example.com/news/day1', date: opts.day + 'T15:10:00Z', source: 'Finanzen.net' },
        { title: `Märkte am ${opts.day}: Zinssorgen bestimmen den Handel - Handelsblatt`, url: 'https://example.com/news/day2', date: opts.day + 'T17:40:00Z', source: 'Handelsblatt' },
      ];
    }
    const key = Object.keys(HEADLINES).find((k) => String(name).toLowerCase().includes(k.toLowerCase().split(' (')[0]));
    const list = HEADLINES[key] || [];
    return list.map((title, i) => ({ title, url: 'https://example.com/news/' + encodeURIComponent(title.slice(0, 40)), date: new Date(Date.now() - (i + 1) * 9 * 3600e3).toISOString(), source: title.split(' - ').pop() }));
  },
};

const COLORS = ['#0b6e4f', '#1d4ed8', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#374151'];
const logos = {
  async logo(domain) {
    const c = COLORS[Math.floor(seeded(domain)() * COLORS.length)];
    const letter = String(domain)[0].toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${c}"/><text x="32" y="43" font-family="Helvetica,Arial" font-size="32" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
    return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  },
};

/** Canned answers so the Claude features can be tried in the demo (no real API call). */
const claude = {
  MODELS: require('../services/claude').MODELS,
  stream,
  async complete({ prompt }) {
    await sleep(300);
    if (/Advocatus Diaboli/.test(prompt)) {
      return JSON.stringify({
        gegenargumente: [
          { titel: 'Kunden bauen eigene Chips', begruendung: 'Die größten Abnehmer entwickeln eigene Beschleuniger. Gelingt das, sinken Stückzahlen und Preissetzungsmacht zugleich.', fruehwarnzeichen: 'Anteil der eigenen Chips in den Investitionsplänen der Cloud-Anbieter steigt.' },
          { titel: 'Investitionszyklus der Rechenzentren', begruendung: 'Die Nachfrage hängt an den Budgets weniger Großkunden. Eine Pause im Ausbau trifft Umsatz und Marge gleichzeitig.', fruehwarnzeichen: 'Sinkende Investitionsprognosen der großen Cloud-Anbieter.' },
          { titel: 'Bewertung lässt wenig Spielraum', begruendung: 'Hohe Erwartungen sind eingepreist. Schon eine leichte Enttäuschung kann den Kurs stark drücken, auch wenn die These intakt bleibt.', fruehwarnzeichen: 'Kurs fällt trotz übertroffener Zahlen.' },
        ],
        killkriterien: [
          { kriterium: 'Bruttomarge dauerhaft unter 60 %', messbar: true, vorschlag: 'Bruttomarge zwei Quartale in Folge unter 60 %' },
          { kriterium: 'Großkunden wechseln zu eigenen Chips', messbar: false, vorschlag: 'Umsatz mit Rechenzentren wächst zwei Quartale in Folge langsamer als die Investitionen der fünf größten Cloud-Anbieter' },
        ],
        fehlende_risiken: ['Exportbeschränkungen für weitere Länder', 'Abhängigkeit von einem einzigen Auftragsfertiger'],
        fragen: ['Was müsste passieren, damit du die Position halbierst?', 'Würdest du heute zum aktuellen Kurs neu kaufen?', 'Welcher Teil deiner These ist bereits im Kurs enthalten?'],
      });
    }
    throw new Error('Demo: kein echter API-Key');
  },
  async completeJson(opts) {
    // radar and calendar: the keyword rules and a note that says it is an example
    const keys = Object.keys(opts.schema?.properties || {});
    if (keys.join() === 'ok') return { ok: true };
    if (keys.includes('tags')) return { tags: [] };
    if (keys.includes('notes')) return { notes: [...opts.prompt.matchAll(/^\[(\d+)\] \S+ \S* ?(\S+) · ([^·\n]+)/gm)].map((m) => ({ i: Number(m[1]), text: `Beispieltext der Demo: Hier ordnet Claude ein, über welchen Kanal „${m[3].trim()}“ auf Zinsen, Währungen und deine größten Positionen wirkt.` })) };
    if (/Quartalszahlen von/.test(opts.prompt)) {
      await sleep(300);
      return {
        kurzfazit: 'Umsatz und Gewinn lagen über den Erwartungen der Analysten, das Wachstum zum Vorjahr bleibt hoch. Die Marge ist stabil.',
        punkte: ['Der Umsatz übertraf die Erwartung leicht, der Gewinn je Aktie deutlicher.', 'Die Bruttomarge liegt auf dem Niveau des Vorquartals.', 'Der Markt reagierte mit einem Kursplus.'],
        ausblick: 'Analysten erwarten fürs nächste Quartal weiteres Umsatzwachstum. Eine Prognose des Unternehmens nennen die Schlagzeilen nicht.',
        these: ['Bruttomarge: unverändert hoch, die These wird nicht berührt.'],
        fragen: ['Ist das Wachstum breit verteilt oder hängt es an wenigen Großkunden?', 'Würdest du zum heutigen Kurs nachkaufen?'],
      };
    }
    return JSON.parse(await this.complete(opts));
  },
};

/**
 * Invented answers of the optional data providers (Finnhub, FMP, EODHD, Alpha Vantage), in
 * their own formats, so the demo and the tests run the real adapters.
 */
async function providerHttp(url, { headers = {} } = {}) {
  await sleep(2);
  const u = new URL(url);
  const key = u.searchParams.get('apikey') || u.searchParams.get('api_token') || headers['X-Finnhub-Token'];
  const json = (status, body, extra = {}) => ({ status, ok: status < 400, data: JSON.stringify(body), headers: { get: (n) => extra[n.toLowerCase()] ?? null } });
  if (!key || /falsch/.test(key)) return json(401, { error: 'Invalid API key' });
  const sym = (u.searchParams.get('symbol') || decodeURIComponent(u.pathname.split('/').pop() || '')).toUpperCase();
  const r = seeded(u.host + sym);
  const q = (k) => { const d = new Date(); d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3 - 3 * k, 0); return d.toISOString().slice(0, 10); };
  const rev = Array.from({ length: 8 }, (_, k) => Math.round((9e10 - k * 3e9) * (0.95 + r() * 0.1)));
  if (u.host === 'finnhub.io') {
    if (u.pathname.endsWith('/stock/metric')) {
      return json(200, {
        metric: { grossMarginTTM: 46.2, operatingMarginTTM: 31.5, netProfitMarginTTM: 24.3, roeTTM: 151.9, peTTM: 34.1, psTTM: 8.9, revenueGrowthTTMYoy: 5.9, revenueGrowthQuarterlyYoy: 7.9, epsGrowthTTMYoy: 9.8, epsGrowthQuarterlyYoy: 12.1, 'totalDebt/totalEquityQuarterly': 1.5, currentDividendYieldTTM: 0.42, marketCapitalization: 3.4e6 },
        series: { quarterly: { grossMargin: [0, 1, 2, 3, 4, 5].map((k) => ({ period: q(k + 1), v: 0.465 - k * 0.002 })), netMargin: [0, 1, 2, 3].map((k) => ({ period: q(k + 1), v: 0.243 - k * 0.003 })), eps: [0, 1, 2, 3, 4].map((k) => ({ period: q(k + 1), v: 1.6 - k * 0.08 })) } },
      }, { 'x-ratelimit-remaining': '58', 'x-ratelimit-limit': '60' });
    }
    if (u.pathname.endsWith('/stock/earnings')) return json(200, [0, 1, 2, 3].map((k) => ({ period: q(k + 1), actual: 1.6 - k * 0.08, estimate: 1.55 - k * 0.08, surprisePercent: 3.2 - k * 0.4, symbol: sym })));
    if (u.pathname.endsWith('/stock/profile2')) return json(200, { currency: 'USD', finnhubIndustry: 'Technology', weburl: 'https://www.apple.com/' });
  }
  if (u.host === 'financialmodelingprep.com') {
    const p = u.pathname.split('/').pop();
    if (p === 'ratios-ttm') return json(200, [{ symbol: sym, grossProfitMarginTTM: 0.462, operatingProfitMarginTTM: 0.315, netProfitMarginTTM: 0.243, priceToEarningsRatioTTM: 34.2, priceToSalesRatioTTM: 8.8, debtToEquityRatioTTM: 1.5, dividendYieldTTM: 0.0042 }]);
    if (p === 'key-metrics-ttm') return json(200, [{ symbol: sym, returnOnEquityTTM: 1.52, marketCap: 3.4e12 }]);
    if (p === 'income-statement') return json(200, rev.map((v, k) => ({ date: q(k + 1), revenue: v, grossProfit: Math.round(v * 0.46), netIncome: Math.round(v * 0.24), epsDiluted: 1.6 - k * 0.08 })));
    if (p === 'earnings') return json(200, [{ date: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), epsActual: null, epsEstimated: 1.7, revenueActual: null, revenueEstimated: 9.6e10 }, ...[0, 1, 2, 3].map((k) => ({ date: q(k + 1), epsActual: 1.6 - k * 0.08, epsEstimated: 1.55 - k * 0.08, revenueActual: rev[k], revenueEstimated: rev[k] * 0.99 }))]);
    if (p === 'profile') return json(200, [{ symbol: sym, sector: 'Technology', industry: 'Consumer Electronics', currency: 'USD', website: 'https://www.apple.com' }]);
  }
  if (u.host === 'eodhd.com' || u.host === 'ws.eodhistoricaldata.com') {
    const [status, body] = fakeEodhd.answer(u, { bars: (code, from) => fakeBars(E.toYahoo(...splitCode(code)) || code, from), intradayBars: (code, step) => shortBars(String(code).includes('.') ? E.toYahoo(...splitCode(code)) : code, step) });
    return typeof body === 'string' ? { status, ok: status < 400, data: body, headers: { get: () => null } } : json(status, body);
  }
  if (u.host === 'www.alphavantage.co') {
    const fn = u.searchParams.get('function');
    if (fn === 'OVERVIEW') return json(200, { Symbol: sym, Sector: 'TECHNOLOGY', Industry: 'ELECTRONIC COMPUTERS', Currency: 'USD', ProfitMargin: '0.243', OperatingMarginTTM: '0.315', ReturnOnEquityTTM: '1.52', RevenueTTM: '391000000000', GrossProfitTTM: '180000000000', TrailingPE: '34.1', ForwardPE: '30.2', PriceToSalesRatioTTM: '8.8', QuarterlyRevenueGrowthYOY: '0.079', QuarterlyEarningsGrowthYOY: '0.121', DividendYield: '0.0042', AnalystTargetPrice: '245' });
    if (fn === 'EARNINGS') return json(200, { symbol: sym, quarterlyEarnings: [0, 1, 2, 3].map((k) => ({ fiscalDateEnding: q(k + 1), reportedDate: q(k + 1), reportedEPS: String(1.6 - k * 0.08), estimatedEPS: String(1.55 - k * 0.08), surprisePercentage: '3.2' })) });
  }
  return json(404, { error: 'not found' });
}

const updates = {
  // the demo pretends the running version is the newest one
  async latestRelease() { await sleep(2); const v = process.env.DEMO_UPDATE || require('../../package.json').version; return { tag: 'v' + v, name: 'Depotwatch ' + v, url: 'https://github.com/Ton107/depotwatch/releases', notes: process.env.DEMO_UPDATE ? '## Neu\n\n- **Eigene Datenquellen** mit API-Key\n- Kill-Kriterien werden automatisch geprüft\n\n## Behoben\n\n- Kleinigkeiten' : '', publishedAt: new Date().toISOString(), assets: process.env.DEMO_UPDATE ? [{ name: `Depotwatch-${v}-mac-arm64.dmg`, url: `https://github.com/Ton107/depotwatch/releases/download/v${v}/Depotwatch-${v}-mac-arm64.dmg` }] : [] }; },
};

module.exports = { yahoo, sec, tradingview, news, logos, claude, pool, providerHttp, updates, WebSocket: FakeSocket((s) => info(s).price), forexfactory: async () => [] };
