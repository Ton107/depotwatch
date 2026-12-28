'use strict';
/**
 * A stand-in for EODHD's server with invented figures, in the formats of the real interface, so
 * the demo and the tests run the real adapters. No figure in here comes from EODHD.
 */
const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
}

/**
 * Invented companies. rev = revenue of the last year in billions, g = growth of the last twelve
 * years (oldest first), gm/om/nm = margins now, trend = change of the margin per year back in time.
 */
const FIRMS = {
  'NVDA.US': { name: 'NVIDIA Corporation', sector: 'Technology', industry: 'Semiconductors', country: 'USA', cur: 'USD', fye: 1, rev: 212, g: [6, 7, 38, 41, 21, -7, 53, 61, 0, 126, 114, 65], gm: 71, om: 59, nm: 53, trend: 3.4, capex: 0.08, rnd: 0.09, sbc: 0.03, cash: 0.28, debt: 0.05, pe: 31, est: [48, 24], split: [['2021-07-20', 4], ['2024-06-10', 10]], about: 'Entwickelt Grafikprozessoren und Rechenplattformen für künstliche Intelligenz, Rechenzentren, Spiele und Fahrzeuge.', target: 1.24 },
  'GOOGL.US': { name: 'Alphabet Inc.', sector: 'Communication Services', industry: 'Internet Content & Information', country: 'USA', cur: 'USD', fye: 12, rev: 398, g: [14, 20, 23, 23, 18, 13, 41, 10, 9, 14, 13, 14], gm: 59, om: 32, nm: 29, trend: 0.8, capex: 0.55, rnd: 0.14, sbc: 0.06, cash: 0.26, debt: 0.06, pe: 27, est: [13, 12], split: [['2022-07-18', 20]], buy: 0.55, about: 'Betreibt die Suchmaschine Google, YouTube, Android und eines der größten Cloud-Geschäfte.', target: 1.12 },
  'MSFT.US': { name: 'Microsoft Corporation', sector: 'Technology', industry: 'Software - Infrastructure', country: 'USA', cur: 'USD', fye: 6, rev: 325, g: [-3, 5, 14, 14, 14, 18, 7, 16, 15, 17, 15, 16], gm: 68, om: 45, nm: 36, trend: 0.9, capex: 0.5, rnd: 0.12, sbc: 0.04, cash: 0.3, debt: 0.14, pe: 33, est: [15, 14], buy: 0.25, div: 0.27, about: 'Verkauft Software, Clouddienste und Geräte, darunter Windows, Office und Azure.', target: 1.18 },
  'AAPL.US': { name: 'Apple Inc.', sector: 'Technology', industry: 'Consumer Electronics', country: 'USA', cur: 'USD', fye: 9, rev: 418, g: [-8, 6, 16, -2, 6, 33, 8, -3, 2, 6, 4, 6], gm: 47, om: 32, nm: 26, trend: 0.5, capex: 0.1, rnd: 0.08, sbc: 0.03, cash: 0.16, debt: 0.24, pe: 33, est: [6, 5], split: [['2020-08-31', 4]], buy: 0.85, div: 0.14, about: 'Verkauft iPhones, Computer, Tablets, Zubehör und Dienste.', target: 1.06 },
  'SAP.XETRA': { name: 'SAP SE', sector: 'Technology', industry: 'Software - Application', country: 'Germany', cur: 'EUR', fye: 12, rev: 38.4, g: [6, 6, 5, 12, -1, 2, 11, 6, 10, 10, 8, 9], gm: 74, om: 27, nm: 19, trend: 0.9, capex: 0.1, rnd: 0.17, sbc: 0.05, cash: 0.24, debt: 0.2, pe: 34, est: [11, 11], div: 0.36, about: 'Entwickelt Unternehmenssoftware für Finanzen, Lieferketten und Personal, zunehmend als Clouddienst.', target: 1.19 },
  'ALV.XETRA': { name: 'Allianz SE', sector: 'Financial Services', industry: 'Insurance - Diversified', country: 'Germany', cur: 'EUR', fye: 12, rev: 124, g: [2, 4, 3, 8, -1, 6, -3, 8, 10, 6, 5, 6], om: 14, nm: 8.8, trend: 0.15, cash: 0.2, debt: 0.24, equity: 0.5, pe: 13.4, est: [5, 5], div: 0.56, buy: 0.2, financial: true, about: 'Versicherer für Leben, Sachschäden und Gesundheit mit einem großen Geschäft in der Vermögensverwaltung.', target: 1.04 },
  'SHL.XETRA': { name: 'Siemens Healthineers AG', sector: 'Healthcare', industry: 'Medical Devices', country: 'Germany', cur: 'EUR', fye: 9, rev: 23.6, g: [3, 1, -3, 8, 0, 24, 21, 0, 3, 5, 4, 3], gm: 39, om: 14, nm: 9.4, trend: -0.1, capex: 0.3, rnd: 0.08, sbc: 0.01, cash: 0.1, debt: 0.62, goodwill: 0.75, pe: 21, est: [5, 6], div: 0.5, about: 'Baut Geräte für Bildgebung, Labordiagnostik und Strahlentherapie.', target: 1.33 },
  'ASML.AS': { name: 'ASML Holding N.V.', sector: 'Technology', industry: 'Semiconductor Equipment & Materials', country: 'Netherlands', cur: 'EUR', fye: 12, rev: 33.5, g: [8, 32, 21, 8, 18, 33, 14, 30, 3, 15, 4, 9], gm: 52, om: 34, nm: 28, trend: 0.9, capex: 0.2, rnd: 0.14, sbc: 0.01, cash: 0.28, debt: 0.12, pe: 35, est: [12, 16], div: 0.25, buy: 0.4, about: 'Baut als einziges Unternehmen Maschinen für die Belichtung modernster Chips.', target: 1.15 },
  // invented hits of the screener
  'NLHT.US': { name: 'Nordlicht Halbleiter', sector: 'Technology', industry: 'Semiconductors', country: 'USA', cur: 'USD', fye: 12, rev: 18.2, g: [7, 9, 12, 4, 10, 28, 22, -9, 4, 12, 14, 11], gm: 57, om: 29, nm: 23, trend: 0.7, capex: 0.22, rnd: 0.15, sbc: 0.03, cash: 0.24, debt: 0.12, pe: 17, est: [13, 12], about: 'Erfundenes Unternehmen der Demo: Leistungshalbleiter für Netze und Fahrzeuge.', target: 1.4, price: 61 },
  'BRGW.US': { name: 'Bergwerk Medizintechnik', sector: 'Healthcare', industry: 'Medical Instruments & Supplies', country: 'USA', cur: 'USD', fye: 12, rev: 9.4, g: [9, 8, 11, 12, 3, 14, 9, 11, 10, 12, 9, 10], gm: 66, om: 26, nm: 20, trend: 0.4, capex: 0.18, rnd: 0.1, sbc: 0.03, cash: 0.2, debt: 0.1, pe: 19, est: [9, 10], buy: 0.3, about: 'Erfundenes Unternehmen der Demo: Implantate und Operationsroboter.', target: 1.31, price: 118 },
  'WLKN.US': { name: 'Wolkenwerk Software', sector: 'Technology', industry: 'Software - Application', country: 'USA', cur: 'USD', fye: 1, rev: 6.1, g: [44, 41, 38, 35, 31, 29, 30, 26, 21, 17, 13, 11], gm: 76, om: 12, nm: 9, trend: 4.2, capex: 0.08, rnd: 0.22, sbc: 0.17, cash: 0.4, debt: 0.1, pe: 44, est: [10, 11], about: 'Erfundenes Unternehmen der Demo: Software für Personalabteilungen.', target: 1.25, price: 84 },
  'KSTN.US': { name: 'Küstenland Logistik', sector: 'Industrials', industry: 'Integrated Freight & Logistics', country: 'USA', cur: 'USD', fye: 12, rev: 41, g: [4, 6, 9, 3, 12, 21, 6, -11, -4, 1, 2, 3], gm: 21, om: 6.8, nm: 4.2, trend: -0.4, capex: 0.62, sbc: 0.004, cash: 0.07, debt: 0.42, pe: 13, est: [3, 4], div: 0.7, about: 'Erfundenes Unternehmen der Demo: Paket- und Seefracht.', target: 1.12, price: 72 },
};
const PRICE = { 'NVDA.US': 172.4, 'GOOGL.US': 291.2, 'MSFT.US': 498, 'AAPL.US': 228.5, 'SAP.XETRA': 241.3, 'ALV.XETRA': 368.9, 'SHL.XETRA': 44.1, 'ASML.AS': 842 };
const firm = (code) => FIRMS[code] || null;
const priceOf = (code) => PRICE[code] || firm(code)?.price || 50;

const str = (v) => (v === null || v === undefined ? null : Number(v).toFixed(2));

/** Year ends (newest first) that have already been reported. */
function yearEnds(f, n) {
  const out = [];
  const now = new Date(Date.now() - 45 * DAY);
  let y = now.getUTCFullYear();
  if (Date.UTC(y, f.fye, 0) > now.getTime()) y--;
  for (let i = 0; i < n; i++) out.push(iso(Date.UTC(y - i, f.fye, 0)));
  return out;
}

const cache = new Map();
/** The whole record of a company in the format of /v1.1/fundamentals. */
function fundamentals(code) {
  const f = firm(code);
  if (!f) return null;
  if (cache.has(code)) return cache.get(code);
  const rnd = seeded(code + ':acc');
  const years = yearEnds(f, 12), price = priceOf(code);
  const rev = [f.rev * 1e9];
  for (let i = 0; i < 11; i++) rev.push(rev[i] / (1 + f.g[f.g.length - 1 - i] / 100));
  const net0 = rev[0] * (f.nm / 100);
  const shares0 = (net0 * f.pe) / price;
  const Y = years.map((end, i) => {
    const wob = (rnd() - 0.5) * 2.4;
    const back = Math.max(-0.75, 1 - (i * f.trend) / Math.max(12, f.nm) + (i ? wob / 30 : 0));
    const cyc = f.g[f.g.length - 1 - i] < 0 ? 0.62 : 1;
    const nm = (f.nm / 100) * back * cyc, om = (f.om / 100) * back * cyc, gm = f.gm ? (f.gm - i * f.trend * 0.35 + (i ? wob * 0.5 : 0)) / 100 : null;
    const R = rev[i], ni = R * nm, da = R * 0.045, ocf = ni + da + R * (f.sbc || 0) + R * (rnd() - 0.45) * 0.02;
    const capex = Math.max(R * 0.01, Math.abs(ocf) * (f.capex || 0.1) * (1 - i * 0.03));
    const sh = shares0 * (1 + (f.buy ? 0.022 * f.buy * 2 : -0.004) * i);
    const assets = R * (f.financial ? 7.5 : 1.35), debt = assets * f.debt * (1 - i * 0.02), equity = assets * (f.equity ? f.equity * 0.13 : 0.92 - f.debt - 0.16);
    return { end, R, gp: gm ? R * gm : null, op: R * om, ni, da, ocf, capex, sh, assets, debt, equity: Math.max(equity, assets * 0.06), cash: assets * (f.financial ? 0.02 : f.cash), rnd: f.rnd ? R * f.rnd : null, sbc: f.sbc ? R * f.sbc : null, div: ni > 0 ? ni * (f.div || 0) : 0, buy: ni > 0 ? ni * (f.buy || 0) : 0, goodwill: assets * (f.goodwill || 0.09) * (i > 5 && f.goodwill ? 0.55 : 1 - i * 0.02), inv: f.financial ? null : R * (0.06 + 0.03 * Math.sin(i)), rec: R * 0.14 };
  });
  const is = (r, k = 1) => ({ date: r.end, filing_date: iso(Date.parse(r.end) + 40 * DAY), currency_symbol: f.cur, totalRevenue: str(r.R * k), grossProfit: r.gp ? str(r.gp * k) : null, operatingIncome: str(r.op * k), ebitda: str((r.op + r.da) * k), netIncome: str(r.ni * k), netIncomeApplicableToCommonShares: str(r.ni * k), incomeBeforeTax: str(r.ni * 1.2 * k), incomeTaxExpense: str(r.ni * 0.2 * k), interestExpense: str(r.debt * 0.032 * k), researchDevelopment: r.rnd ? str(r.rnd * k) : null, depreciationAndAmortization: str(r.da * k) });
  const cf = (r, k = 1) => ({ date: r.end, filing_date: iso(Date.parse(r.end) + 40 * DAY), currency_symbol: f.cur, totalCashFromOperatingActivities: str(r.ocf * k), capitalExpenditures: str(r.capex * k), freeCashFlow: str((r.ocf - r.capex) * k), dividendsPaid: str(r.div * k), salePurchaseOfStock: str(-r.buy * k), stockBasedCompensation: r.sbc ? str(r.sbc * k) : null });
  const bs = (r, end = r.end) => ({ date: end, filing_date: iso(Date.parse(end) + 40 * DAY), currency_symbol: f.cur, cash: str(r.cash * 0.4), shortTermInvestments: str(r.cash * 0.6), cashAndShortTermInvestments: str(r.cash), shortLongTermDebtTotal: str(r.debt), longTermDebt: str(r.debt * 0.85), shortTermDebt: str(r.debt * 0.15), netDebt: str(r.debt - r.cash * 0.4), totalStockholderEquity: str(r.equity), totalAssets: str(r.assets), totalLiab: str(r.assets - r.equity), totalCurrentAssets: f.financial ? null : str(r.assets * 0.42), totalCurrentLiabilities: f.financial ? null : str(r.assets * 0.23), inventory: r.inv ? str(r.inv) : null, netReceivables: str(r.rec), goodWill: str(r.goodwill), intangibleAssets: str(r.goodwill * 0.3), commonStockSharesOutstanding: str(r.sh) });
  const by = (list) => Object.fromEntries(list.map((x) => [x.date, x]));
  // quarters: the share of each quarter rises through the year in proportion to the growth
  const Q = [];
  const month = (end, k) => { const d = new Date(end + 'T00:00:00Z'); return iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 - 3 * k, 0)); };
  Y.slice(0, 10).forEach((r, i) => {
    const g = f.g[f.g.length - 1 - i] / 100, w = [3, 2, 1, 0].map((k) => (1 + g) ** (-k / 4) * (1 + (rnd() - 0.5) * 0.03)), sum = w.reduce((a, b) => a + b, 0);
    [0, 1, 2, 3].forEach((k) => Q.push({ r: { ...r, end: month(r.end, k), sh: r.sh * (1 + (f.buy ? 0.005 : -0.001) * k) }, k: w[3 - k] / sum }));
  });
  // the running year: quarters since the last business year
  const next = [];
  const g1 = f.est[0] / 100;
  for (let k = 1; k <= 3; k++) {
    const end = month(iso(Date.UTC(new Date(Y[0].end).getUTCFullYear() + 1, new Date(Y[0].end).getUTCMonth() + 1, 0)), 4 - k);
    if (Date.parse(end) + 40 * DAY < Date.now()) next.unshift({ r: { ...Y[0], end, R: Y[0].R * (1 + g1), gp: Y[0].gp ? Y[0].gp * (1 + g1) * 1.005 : null, op: Y[0].op * (1 + g1), ni: Y[0].ni * (1 + g1), ocf: Y[0].ocf * (1 + g1), capex: Y[0].capex * (1 + g1), rec: Y[0].rec * (1 + g1), inv: Y[0].inv ? Y[0].inv * (1 + g1 * 1.3) : null }, k: 0.235 + k * 0.007 });
  }
  const quarters = [...next, ...Q];
  const eps = quarters.map((q) => (q.r.ni * q.k) / q.r.sh);
  const hist = quarters.slice(0, 24).map((q, i) => { const a = eps[i] * 1.06, e = a * (0.93 + rnd() * 0.1); return { reportDate: iso(Date.parse(q.r.end) + 36 * DAY), date: q.r.end, currency: f.cur, epsActual: Math.round(a * 100) / 100, epsEstimate: Math.round(e * 100) / 100, surprisePercent: Math.round((a / e - 1) * 1e4) / 100, beforeAfterMarket: 'AfterMarket' }; });
  const y0 = iso(Date.UTC(new Date(Y[0].end).getUTCFullYear() + 1, new Date(Y[0].end).getUTCMonth() + 1, 0)), y1 = iso(Date.UTC(new Date(Y[0].end).getUTCFullYear() + 2, new Date(Y[0].end).getUTCMonth() + 1, 0));
  const e0 = (Y[0].ni / Y[0].sh) * 1.06, e1 = e0 * (1 + g1 * 1.15), e2 = e1 * (1 + (f.est[1] / 100) * 1.15);
  const trend = (date, period, type, avg, ago, R, g) => ({ date, period, type, growth: str(avg / ago - 1), earningsEstimateAvg: str(avg), earningsEstimateLow: str(avg * 0.92), earningsEstimateHigh: str(avg * 1.09), earningsEstimateYearAgoEps: str(ago), earningsEstimateNumberOfAnalysts: '28.0000', earningsEstimateGrowth: String(avg / ago - 1), revenueEstimateAvg: str(R), revenueEstimateLow: str(R * 0.96), revenueEstimateHigh: str(R * 1.05), revenueEstimateNumberOfAnalysts: '27.00', revenueEstimateGrowth: String(g), epsTrend30daysAgo: str(avg * 0.99), epsTrend90daysAgo: str(avg * (f.trend > 0 ? 0.965 : 1.03)), epsRevisionsUpLast30days: '9.0000', epsRevisionsDownLast30days: '3.0000' });
  const lastQ = quarters[0];
  const nq = iso(Date.UTC(new Date(lastQ.r.end).getUTCFullYear(), new Date(lastQ.r.end).getUTCMonth() + 4, 0));
  const cap = price * Y[0].sh;
  // the headline figures follow from the same accounts, so no two pages of the demo disagree
  const ttm = (k) => quarters.slice(0, 4).reduce((a, q) => a + (q.r[k] || 0) * q.k, 0);
  const left = Math.max(0, Math.min(1, (Date.parse(y0) - Date.now()) / (365 * DAY))), nextEps = e1 * left + e2 * (1 - left);
  const j = {
    General: { Code: code.split('.')[0], Type: 'Common Stock', Name: f.name, Exchange: code.split('.')[1], CurrencyCode: f.cur, CountryName: f.country, ISIN: '', PrimaryTicker: code, FiscalYearEnd: '', Sector: f.sector, Industry: f.industry, Description: f.about, FullTimeEmployees: Math.round(f.rev * 900 + 2000), WebURL: '', IPODate: '1999-01-22', Officers: { 0: { Name: 'Alex Beispiel', Title: 'Chief Executive Officer' } }, UpdatedAt: iso(Date.now()) },
    Highlights: { MarketCapitalization: cap, PERatio: cap / ttm('ni'), WallStreetTargetPrice: Math.round(price * f.target * 100) / 100, DividendYield: Y[0].div / cap, ProfitMargin: f.nm / 100, OperatingMarginTTM: f.om / 100, ReturnOnEquityTTM: Y[0].ni / Y[0].equity, QuarterlyRevenueGrowthYOY: quarters.length > 4 ? (quarters[0].r.R * quarters[0].k) / (quarters[4].r.R * quarters[4].k) - 1 : g1, QuarterlyEarningsGrowthYOY: g1 * 1.1 },
    Valuation: { TrailingPE: cap / ttm('ni'), ForwardPE: price / nextEps, PriceSalesTTM: cap / ttm('R') },
    SharesStats: { SharesOutstanding: Y[0].sh, PercentInsiders: 4.1, PercentInstitutions: 68.2, ShortPercentFloat: 0.011 },
    Technicals: { Beta: 1.2, '52WeekHigh': price * 1.2, '52WeekLow': price * 0.7 },
    SplitsDividends: { ForwardAnnualDividendRate: Y[0].div / Y[0].sh, ForwardAnnualDividendYield: Y[0].div / cap, ExDividendDate: iso(Date.now() - 40 * DAY) },
    AnalystRatings: { Rating: 4.2, TargetPrice: Math.round(price * f.target * 100) / 100, StrongBuy: 21, Buy: 11, Hold: 7, Sell: 1, StrongSell: 0 },
    Holders: code.endsWith('.US') ? { Institutions: { 0: { name: 'Beispiel Asset Management', totalShares: 8.4, change_p: 1.2 }, 1: { name: 'Muster Fonds', totalShares: 6.9, change_p: -0.6 } } } : null,
    outstandingShares: { quarterly: Object.fromEntries(quarters.map((q, i) => [i, { date: q.r.end, dateFormatted: q.r.end, sharesMln: str(q.r.sh / 1e6), shares: Math.round(q.r.sh) }])) },
    Earnings: {
      History: Object.fromEntries(hist.map((h) => [h.date, h])),
      Trend: { Quarterly: { [nq]: { ...trend(nq, '0q', 'quarterly', eps[0] * 1.1, eps[Math.min(3, eps.length - 1)] * 1.06, lastQ.r.R * lastQ.k * 1.04, g1) } }, Annual: { [y0]: trend(y0, '0y', 'yearly', e1, e0, Y[0].R * (1 + g1), g1), [y1]: trend(y1, '+1y', 'yearly', e2, e1, Y[0].R * (1 + g1) * (1 + f.est[1] / 100), f.est[1] / 100) } },
      Annual: Object.fromEntries(Y.map((r) => [r.end, { date: r.end, epsActual: Math.round((r.ni / r.sh) * 1.06 * 100) / 100 }])),
    },
    Financials: {
      Income_Statement: { currency_symbol: f.cur, yearly: by(Y.map((r) => is(r))), quarterly: by(quarters.map((q) => is(q.r, q.k))) },
      Cash_Flow: { currency_symbol: f.cur, yearly: by(Y.map((r) => cf(r))), quarterly: by(quarters.map((q) => cf(q.r, q.k))) },
      Balance_Sheet: { currency_symbol: f.cur, yearly: by(Y.map((r) => bs(r))), quarterly: by(quarters.map((q) => bs(q.r))) },
    },
  };
  cache.set(code, j);
  return j;
}

const ETF = {
  General: { Name: 'iShares Core MSCI World UCITS ETF', UpdatedAt: iso(Date.now()) },
  ETF_Data: {
    ISIN: 'IE00B4L5Y983', Index_Name: 'MSCI World', NetExpenseRatio: '0.00200', TotalAssets: '112000000000',
    World_Regions: { 'North America': { 'Equity_%': '74.6' }, 'Europe Developed': { 'Equity_%': '12.9' }, 'United Kingdom': { 'Equity_%': '3.6' }, Japan: { 'Equity_%': '5.4' }, Australasia: { 'Equity_%': '1.7' }, 'Asia Developed': { 'Equity_%': '1.6' } },
    Sector_Weights: { Technology: { 'Equity_%': '26.8' }, 'Financial Services': { 'Equity_%': '16.1' }, Industrials: { 'Equity_%': '11.2' }, 'Consumer Cyclicals': { 'Equity_%': '10.3' }, Healthcare: { 'Equity_%': '9.6' }, 'Communication Services': { 'Equity_%': '8.4' }, 'Consumer Defensive': { 'Equity_%': '5.7' }, Energy: { 'Equity_%': '3.6' }, 'Basic Materials': { 'Equity_%': '3.1' }, Utilities: { 'Equity_%': '2.7' }, 'Real Estate': { 'Equity_%': '1.9' } },
    Holdings: Object.fromEntries([['NVDA', 'NVIDIA Corporation', 5.4], ['AAPL', 'Apple Inc', 4.9], ['MSFT', 'Microsoft Corporation', 4.3], ['AMZN', 'Amazon.com Inc', 2.7], ['GOOGL', 'Alphabet Inc Class A', 2.2], ['GOOG', 'Alphabet Inc Class C', 1.9], ['META', 'Meta Platforms Inc', 1.8], ['AVGO', 'Broadcom Inc', 1.7], ['JPM', 'JPMorgan Chase & Co', 1.1], ['LLY', 'Eli Lilly and Company', 1.0], ['ASML', 'ASML Holding NV', 0.45], ['SAP', 'SAP SE', 0.35], ['ALV', 'Allianz SE', 0.2]].map(([c, n, p]) => [`${c}.US`, { Code: c, Exchange: 'US', Name: n, Sector: '', Country: '', 'Assets_%': p }])),
  },
};

const NEWS = (f) => [
  [0.4, `${f.name}: Nachfrage bleibt hoch, Management bestätigt Ausblick`, `${f.name} hat auf einer Branchenkonferenz den Ausblick für das laufende Geschäftsjahr bestätigt. Die Nachfrage der Großkunden sei unverändert hoch, sagte der Finanzchef. Engpässe bei Zulieferern hätten sich entspannt. Analysten sehen vor allem die Entwicklung der Marge als offenen Punkt, weil neue Produkte zunächst teurer in der Herstellung sind. (Erfundener Artikel der Demo.)`],
  [-0.52, `${f.name}: Wettbewerber senkt Preise, Anleger werden vorsichtig`, `Ein Wettbewerber von ${f.name} hat die Preise für vergleichbare Produkte deutlich gesenkt. Beobachter rechnen damit, dass der Druck auf die Margen im nächsten Jahr zunimmt. Das Unternehmen wollte sich dazu nicht äußern. (Erfundener Artikel der Demo.)`],
  [0.18, `${f.name} investiert in neue Kapazitäten`, `${f.name} will die Investitionen im kommenden Jahr erhöhen und begründet das mit langfristigen Verträgen. Der freie Cashflow dürfte dadurch vorübergehend langsamer wachsen. (Erfundener Artikel der Demo.)`],
  [0.61, `${f.name} hebt die Prognose an`, `Nach einem starken Quartal hebt ${f.name} die Prognose für den Umsatz an. Vor allem das Geschäft mit Großkunden wuchs schneller als erwartet. (Erfundener Artikel der Demo.)`],
  [-0.2, `Aufsicht prüft Verträge von ${f.name}`, `Eine Aufsichtsbehörde prüft einzelne Verträge von ${f.name} mit Großkunden. Ein Verfahren wurde bisher nicht eröffnet. (Erfundener Artikel der Demo.)`],
  [0.05, `${f.name}: Was Anleger vor den nächsten Zahlen wissen sollten`, `Ein Überblick über Erwartungen, Bewertung und offene Fragen zu ${f.name}. (Erfundener Artikel der Demo.)`],
];

function series(name, n, start, vol, step = 1) {
  const r = seeded('macro:' + name); const out = []; let v = start;
  for (let i = 0; i < n; i++) { const t = Date.now() - (i + 1) * step * DAY; if (step === 1 && new Date(t).getUTCDay() % 6 === 0) continue; out.push([iso(t), v]); v -= (r() - 0.5) * vol; }
  return out;
}

/** Invented US yields (or real yields) of all maturities by day, newest first. */
function usRates(real) {
  const base = real ? { '5Y': 1.35, '7Y': 1.55, '10Y': 1.78, '20Y': 2.2, '30Y': 2.45 } : { '1M': 3.62, '3M': 3.58, '6M': 3.5, '1Y': 3.42, '2Y': 3.38, '3Y': 3.41, '5Y': 3.6, '7Y': 3.82, '10Y': 4.12, '20Y': 4.66, '30Y': 4.79 };
  return series('us10', 800, 0, 0.09).flatMap(([d, v]) => { const age = (Date.now() - Date.parse(d)) / DAY / 365; return Object.entries(base).map(([t, r]) => ({ date: d, tenor: t, rate: Math.round((r + v * 0.6 + (/M|^1Y|^2Y/.test(t) ? age * 0.75 : age * 0.12)) * 100) / 100 })); });
}
/** Invented yields of government bonds: level today, size of a day's move; the US ones follow the curve above. */
const BONDS = { US2Y: null, US10Y: null, US30Y: null, DE2Y: [2.02, 0.05], DE10Y: [2.74, 0.06], DE30Y: [3.31, 0.06], FR2Y: [2.2, 0.05], FR10Y: [3.42, 0.06], IT2Y: [2.31, 0.06], IT10Y: [3.58, 0.07], IT30Y: [4.4, 0.07], GB2Y: [3.7, 0.07], GB10Y: [4.46, 0.08], GB30Y: [5.2, 0.08], JP2Y: [1.1, 0.03], JP10Y: [1.98, 0.04], JP30Y: [3.35, 0.06] };

/** Answers one request; `bars` gives daily bars of a Yahoo symbol so prices fit the rest of the demo. */
function answer(u, { bars, intradayBars } = {}) {
  const p = decodeURIComponent(u.pathname), q = u.searchParams;
  const code = p.split('/').filter(Boolean);
  const ok = (body) => [200, body];
  if (u.host === 'ws.eodhistoricaldata.com') return ok((intradayBars?.(q.get('symbol'), '1m') || []).slice(-200).map((b) => ({ s: q.get('symbol'), i: '1m', t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
  if (p === '/api/user') return ok({ name: 'Demo', subscriptionType: 'monthly', subscriptionMode: 'paid', apiRequests: 40, apiRequestsDate: iso(Date.now()), dailyRateLimit: 100000, extraLimit: 500, availableDataFeeds: ['Fundamentals', 'News API'] });
  if (/\/fundamentals\//.test(p)) {
    const c = code[code.length - 1];
    if (/^(EUNL|SWDA|IWDA)\./.test(c)) return ok(ETF);
    const j = fundamentals(c);
    return j ? ok(j) : [404, 'Ticker Not Found.'];
  }
  if (p === '/api/exchange-symbol-list/GBOND') return ok([...Object.keys(BONDS), 'US3M', 'AU10Y'].map((c) => ({ Code: c, Name: `${c} Bond Yield`, Exchange: 'GBOND', Type: 'BOND' })));
  if (/^\/api\/eod\/[A-Z]{2}\d+Y\.GBOND$/.test(p)) { const c = code[2].split('.')[0], b = BONDS[c]; const rows = c.startsWith('US') && c in BONDS ? usRates(false).filter((x) => x.tenor === c.slice(2)).map((x) => [x.date, x.rate]) : b ? series('bond:' + c, 780, b[0], b[1]) : null; return rows ? ok(rows.map(([d, v]) => ({ date: d, open: v, high: v, low: v, close: Math.round(v * 1000) / 1000, volume: 0 }))) : [404, 'Ticker Not Found.']; }
  if (p.startsWith('/api/eod/')) return ok((bars?.(code[2], q.get('from')) || []).map((b) => ({ date: iso(b.t), open: b.o, high: b.h, low: b.l, close: b.c, adjusted_close: b.c, volume: b.v })));
  if (p.startsWith('/api/intraday/')) return ok((intradayBars?.(code[2], q.get('interval')) || []).map((b) => ({ timestamp: b.t / 1000, gmtoffset: 0, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })));
  if (p.startsWith('/api/splits/')) return ok([]); // the invented prices and accounts are in today's shares
  if (p.startsWith('/api/div/')) { const j = fundamentals(code[2]); const y = Object.values(j?.Financials.Cash_Flow.yearly || {}); return ok(y.flatMap((r) => { const a = Number(r.dividendsPaid) / Number(j.Financials.Balance_Sheet.yearly[r.date].commonStockSharesOutstanding); return a > 0 ? [{ date: iso(Date.parse(r.date) + 120 * DAY), paymentDate: iso(Date.parse(r.date) + 124 * DAY), value: Math.round(a * 100) / 100, currency: j.General.CurrencyCode }] : []; }).filter((x) => Date.parse(x.date) < Date.now())); }
  if (p.startsWith('/api/real-time/')) { const all = [code[2], ...(q.get('s') || '').split(',').filter(Boolean)]; const rows = all.map((c) => ({ code: c, timestamp: Math.floor(Date.now() / 1000) - 900, gmtoffset: 0, open: priceOf(c), high: priceOf(c), low: priceOf(c), close: priceOf(c), previousClose: priceOf(c) * 0.99, volume: 1000 })); return ok(rows.length > 1 ? rows : rows[0]); }
  if (p === '/api/news') { const f = firm(q.get('s')); return ok(f ? NEWS(f).map(([pol, title, content], i) => ({ date: new Date(Date.now() - (i * 3.7 + 0.4) * DAY).toISOString(), title, content, link: `https://example.com/demo/${i}`, symbols: [q.get('s')], tags: ['EARNINGS'], sentiment: { polarity: pol, neg: 0.1, neu: 0.7, pos: 0.2 } })) : []); }
  if (p === '/api/sentiments') { const c = q.get('s'), r = seeded('sent:' + c); let v = 0.25; const out = []; for (let i = 0; i < 200; i++) { v = Math.max(-0.7, Math.min(0.85, v * 0.94 + (r() - 0.46) * 0.22)); out.push({ date: iso(Date.now() - i * DAY), count: 2 + Math.floor(r() * 22), normalized: Math.round(v * 1e4) / 1e4 }); } return ok({ [c]: out }); }
  if (p === '/api/calendar/earnings') return ok({ type: 'Earnings', earnings: (q.get('symbols') || '').split(',').filter(Boolean).map((c) => ({ code: c, report_date: iso(Date.now() + 34 * DAY), date: iso(Date.now() - 5 * DAY), before_after_market: 'AfterMarket', currency: 'USD', actual: null, estimate: 1.2 })) });
  if (p === '/api/calendar/dividends') { const f = firm(q.get('filter[symbol]')); return ok({ meta: {}, data: f?.div ? [{ date: iso(Date.now() + 26 * DAY), symbol: q.get('filter[symbol]'), amount: 1.1, currency: f.cur }] : [], links: { next: null } }); }
  if (/\/sec-filings\/.+\/form4$/.test(p)) { const c = code[2], pr = priceOf(c); const t = (i, name, title, tc, sh) => ({ filed_at: iso(Date.now() - i * DAY + DAY), non_derivative: [{ reporting_owner_name: name, is_director: !title, is_officer: Boolean(title), officer_title: title, transaction_date: iso(Date.now() - i * DAY) + 'T00:00:00+00:00', transaction_code: tc, shares_amount: sh, price_per_share: pr * (1 + i / 900), total_value: sh * pr * (1 + i / 900) }] }); return ok({ data: [t(9, 'BEISPIEL ALEX', 'Chief Executive Officer', 'S', 42000), t(31, 'MUSTER KIM', 'Chief Financial Officer', 'S', 12000), t(58, 'DEMO ROBIN', null, 'P', 2500), t(96, 'BEISPIEL ALEX', 'Chief Executive Officer', 'S', 40000)], meta: { total: 4 } }); }
  if (/\/sec-filings\/.+\/8k$/.test(p)) { const f = firm(code[2]); return ok({ data: f ? [{ filed_at: iso(Date.now() - 38 * DAY), items: ['2.02', '9.01'], item_sections: [{ item: '2.02', title: 'Results of Operations and Financial Condition', text: `${f.name} announced results for the quarter. Demand remained strong across all segments. The company expects gross margin to stay close to the level of the last quarter. (Invented text of the demo.)` }] }] : [] }); }
  if (p === '/api/congressional-trades') return ok({ data: [['Beispiel, Pat', 'Democrat', 'senate', 'purchase', 12, 15001, 50000], ['Muster, Lee', 'Republican', 'house', 'sale', 40, 1001, 15000]].map(([n, party, chamber, type, d, a, b]) => ({ chamber, member: { full_name: n, party, state: 'CA' }, asset: { symbol: q.get('symbol'), asset_type: 'Stock' }, transaction: { type, transaction_date: iso(Date.now() - d * DAY), disclosure_date: iso(Date.now() - (d - 9) * DAY), amount_range: `$${a.toLocaleString('en-US')} - $${b.toLocaleString('en-US')}`, amount_low: a, amount_high: b }, source: { filing_url: 'https://example.com/demo' } })) });
  if (/\/sec-companies\/.+\/segments$/.test(p)) {
    const j = fundamentals(code[2]); if (!j) return [404, { error: 'not found' }];
    const y = Object.values(j.Financials.Income_Statement.yearly).slice(0, 4);
    const split = { 'NVDA.US': [['DataCenterMember', 0.88, 0.02], ['GamingMember', 0.07, -0.01], ['AutomotiveMember', 0.03, -0.004], ['ProfessionalVisualizationMember', 0.02, -0.006]], 'GOOGL.US': [['GoogleSearchOtherMember', 0.55, -0.01], ['GoogleCloudMember', 0.16, 0.02], ['YouTubeAdvertisingRevenueMember', 0.1, 0], ['SubscriptionsPlatformsAndDevicesMember', 0.12, 0], ['GoogleNetworkMember', 0.07, -0.01]] }[code[2]] || [['ProductMember', 0.62, -0.01], ['ServiceMember', 0.38, 0.01]];
    const geo = [['US', 0.46, 0], ['TW', 0.21, 0.01], ['CN', 0.13, -0.02], ['OtherCountries', 0.2, 0.01]];
    return ok({ data: y.flatMap((r, i) => [...split.map(([m, s, d]) => ({ axis: 'ProductOrService', member: m, concept: 'Revenues', value: Math.round(r.totalRevenue * (s - d * i)), unit: 'USD', period_end: r.date })), ...geo.map(([m, s, d]) => ({ axis: 'Geographic', member: m, concept: 'Revenues', value: Math.round(r.totalRevenue * (s - d * i)), unit: 'USD', period_end: r.date }))]) });
  }
  if (p === '/api/screener') {
    const f = JSON.parse(q.get('filters') || '[]'), ex = f.find((x) => x[0] === 'exchange')?.[2];
    const list = Object.entries(FIRMS).filter(([c]) => (ex === 'us' ? c.endsWith('.US') && !/^(NVDA|AAPL)/.test(c) : ex === 'xetra' ? c.endsWith('.XETRA') : ex === 'as' ? c.endsWith('.AS') : false));
    const r = seeded('screen' + (q.get('signals') || '') + ex);
    return ok({ data: list.map(([c, x]) => ({ code: c.split('.')[0], name: x.name, exchange: ex === 'us' ? 'NASDAQ' : ex.toUpperCase(), currency_symbol: x.cur === 'USD' ? '$' : '€', sector: x.sector, industry: x.industry, market_capitalization: Math.round(x.rev * 1e9 * (x.nm / 100) * x.pe), earnings_share: 3.1, dividend_yield: 0.012, refund_1d_p: -r() * 5, refund_5d_p: -4 - r() * 9, refund_ytd_p: -r() * 30, adjusted_close: priceOf(c) })) });
  }
  if (p.startsWith('/api/ust/')) {
    const year = Number(q.get('filter[year]')) || new Date().getUTCFullYear();
    const data = usRates(p.includes('real')).filter((x) => Number(x.date.slice(0, 4)) === year);
    return ok({ meta: { total: data.length }, data, links: { next: null } });
  }
  if (p === '/api/rates/policy-rates') { const fed = q.get('filter[central_bank]') === 'FED'; const steps = fed ? [[0, 3.75], [55, 4], [100, 4.25], [330, 4.5], [420, 5.5]] : [[0, 2], [190, 2.25], [260, 2.5], [330, 3], [500, 4]]; const data = []; for (let i = 700; i >= 0; i -= 7) { const s = [...steps].reverse().find(([d]) => i >= d) || steps[0]; data.push({ date: iso(Date.now() - i * DAY), code: fed ? 'FED_TARGET_UPPER' : 'ECB_DFR', rate: s[1] }); } return ok({ data, links: { next: null } }); }
  if (p === '/api/spreads/funding-stress') return ok({ data: series('fund', 250, 2, 3).map(([d, v]) => ({ date: d, code: 'EFFR_SOFR', value_bps: Math.round(v) })) });
  if (p === '/api/credit-risk/corporate/cmdi') return ok({ data: series('cmdi', 200, 0.21, 0.03, 7).map(([d, v]) => ({ as_of_date: d, market_cmdi: Math.max(0.05, v), ig_cmdi: v * 0.8, hy_cmdi: v * 1.7 })) });
  if (p === '/api/economic-events') return ok(q.get('country') === 'US' ? [['Nonfarm Payrolls', 18, 64, 78, 85], ['Core Inflation Rate', 13, 2.8, 2.9, 3.0], ['ISM Manufacturing PMI', 26, 49.6, 49.1, 48.7], ['Fed Interest Rate Decision', -20, null, 3.75, 3.75], ['Retail Sales', -12, null, 0.3, 0.1], ['Redbook', -3, null, null, 5.1]].map(([type, d, a, e, pr]) => ({ type, comparison: null, period: '', country: 'US', date: iso(Date.now() - d * DAY) + ' 13:30:00', actual: a, previous: pr, estimate: e })) : []);
  if (p.startsWith('/api/search/')) { const s = code[2].toUpperCase(); return ok(Object.entries(FIRMS).filter(([c, f]) => c.startsWith(s) || f.name.toUpperCase().includes(s)).map(([c, f]) => ({ Code: c.split('.')[0], Exchange: c.split('.')[1], Name: f.name, Type: 'Common Stock', Currency: f.cur, ISIN: null, isPrimary: true, previousClose: priceOf(c) }))); }
  return [404, { error: 'not found' }];
}

module.exports = { answer, fundamentals, FIRMS, priceOf };
