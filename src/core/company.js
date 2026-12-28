'use strict';
/**
 * Company dossier: income statement, balance sheet and cash flow over many years in one shape,
 * whatever source they come from, plus estimates, results against the estimate and a profile.
 *
 * Amounts are in the reporting currency, percentages are percent numbers (12.5 = 12.5 %).
 * Rows are sorted newest first. `known` is the day on which the figures were published, so that
 * a valuation of the past never uses numbers nobody could know at the time.
 */

const FLOWS = ['revenue', 'grossProfit', 'operatingIncome', 'ebitda', 'netIncome', 'pretax', 'tax', 'interest', 'rnd', 'da', 'ocf', 'capex', 'fcf', 'dividends', 'buyback', 'sbc'];
const LEVELS = ['cash', 'debt', 'equity', 'assets', 'currentAssets', 'currentLiabilities', 'inventory', 'receivables', 'goodwill', 'intangibles', 'shares'];
const DAY = 864e5;
const MAX_YEARS = 16;
const MAX_QUARTERS = 48;

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() && !/^(none|null|nan|-|n\/a|na)$/i.test(v.trim())) { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
  return undefined;
};
const ok = Number.isFinite;
const first = (...xs) => xs.map(num).find((x) => x !== undefined);
const abs = (v) => { const n = num(v); return n === undefined ? undefined : Math.abs(n); };
const neg = (v) => { const n = num(v); return n === undefined ? undefined : -n; };
const pct = (v) => { const n = num(v); return n === undefined ? undefined : n * 100; };
/** Zero where a real zero is not plausible: the source writes 0 for "not available". */
const some = (...xs) => { const v = first(...xs); return v === 0 ? undefined : v; };
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const dayOf = (v) => { const s = String(v || '').slice(0, 10); return isDay(s) ? s : ''; };
const ms = (day) => Date.parse(day + 'T00:00:00Z');
const addDays = (day, n) => new Date(ms(day) + n * DAY).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((ms(a) - ms(b)) / DAY);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const text = (v, n = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (o) => (Array.isArray(o) ? o : o && typeof o === 'object' ? Object.values(o) : []);

/** Free cash flow, net of what the source leaves out. */
function complete(r) {
  if (!ok(r.fcf) && ok(r.ocf) && ok(r.capex)) r.fcf = r.ocf - r.capex;
  if (!ok(r.capex) && ok(r.ocf) && ok(r.fcf)) r.capex = r.ocf - r.fcf;
  if (!ok(r.ebitda) && ok(r.operatingIncome) && ok(r.da)) r.ebitda = r.operatingIncome + r.da;
  return clean(r);
}

// ------------------------------------------------------------------ EODHD

/** EODHD fundamentals (the whole answer) -> dossier part. */
function fromEodhd(j) {
  if (!j || typeof j !== 'object') return null;
  const G = j.General || {}, H = j.Highlights || {}, S = j.SharesStats || {}, T = j.Technicals || {}, D = j.SplitsDividends || {}, E = j.Earnings || {}, V = j.Valuation || {};
  const fin = j.Financials || {};
  const report = new Map(list(E.History).map((x) => [dayOf(x.date), dayOf(x.reportDate)]));
  const shareQ = new Map(list(j.outstandingShares?.quarterly).map((x) => [dayOf(x.dateFormatted), num(x.shares)]));
  const shareY = new Map(list(j.outstandingShares?.annual).map((x) => [String(x.date || '').slice(0, 4), num(x.shares)]));
  const adjusted = new Map(list(E.Annual).map((x) => [dayOf(x.date), num(x.epsActual)]));

  const rows = (period) => {
    const by = new Map();
    const put = (section, map) => {
      for (const x of list(fin[section]?.[period])) {
        const end = dayOf(x?.date);
        if (end) by.set(end, { ...(by.get(end) || { end, filed: dayOf(x.filing_date) }), ...clean(map(x)) });
      }
    };
    put('Income_Statement', (x) => ({
      revenue: some(x.totalRevenue), grossProfit: some(x.grossProfit), operatingIncome: some(x.operatingIncome, x.ebit), ebitda: some(x.ebitda),
      netIncome: some(x.netIncomeApplicableToCommonShares, x.netIncome), pretax: some(x.incomeBeforeTax), tax: first(x.incomeTaxExpense, x.taxProvision),
      interest: some(abs(x.interestExpense)), rnd: some(abs(x.researchDevelopment)), da: some(x.depreciationAndAmortization, x.reconciledDepreciation),
    }));
    put('Cash_Flow', (x) => ({
      ocf: some(x.totalCashFromOperatingActivities), capex: some(abs(x.capitalExpenditures)), fcf: some(x.freeCashFlow),
      dividends: abs(x.dividendsPaid), buyback: neg(x.salePurchaseOfStock), sbc: some(abs(x.stockBasedCompensation)),
    }));
    put('Balance_Sheet', (x) => {
      const parts = [x.shortTermDebt, x.longTermDebt].map(num).filter(ok);
      const net = num(x.netDebt), cashOnly = first(x.cash, x.cashAndEquivalents);
      const sum = parts.reduce((a, b) => a + b, 0);
      return {
        cash: some(x.cashAndShortTermInvestments, ok(num(x.cash)) ? num(x.cash) + (num(x.shortTermInvestments) || 0) : undefined, x.cashAndEquivalents),
        debt: some(x.shortLongTermDebtTotal) ?? (sum > 0 ? sum : ok(net) && ok(cashOnly) ? Math.max(0, net + cashOnly) : undefined),
        equity: some(x.totalStockholderEquity), assets: some(x.totalAssets), currentAssets: some(x.totalCurrentAssets), currentLiabilities: some(x.totalCurrentLiabilities),
        inventory: some(x.inventory), receivables: some(x.netReceivables), goodwill: some(x.goodWill), intangibles: some(x.intangibleAssets),
        shares: some(x.commonStockSharesOutstanding),
      };
    });
    return [...by.values()].filter((r) => ok(r.revenue) || ok(r.netIncome) || ok(r.assets)).map((r) => {
      const { filed, ...x } = r;
      if (period === 'quarterly') x.shares = shareQ.get(r.end) ?? x.shares;
      else {
        x.shares = x.shares ?? shareY.get(r.end.slice(0, 4));
        if (ok(adjusted.get(r.end))) x.epsAdj = adjusted.get(r.end);
      }
      x.known = report.get(r.end) || (filed && gap(filed, r.end) > 5 ? filed : '');
      return complete(x);
    });
  };

  const today = new Date().toISOString().slice(0, 10);
  const T0 = E.Trend || {};
  const trend = (T0.Quarterly || T0.Annual ? [...list(T0.Quarterly), ...list(T0.Annual)] : list(T0)).map((t) => ({
    end: dayOf(t.date), kind: t.type === 'yearly' || /y$/.test(String(t.period)) ? 'y' : 'q', period: String(t.period || ''),
    eps: num(t.earningsEstimateAvg), epsLow: num(t.earningsEstimateLow), epsHigh: num(t.earningsEstimateHigh), epsN: num(t.earningsEstimateNumberOfAnalysts), epsGrowth: pct(t.earningsEstimateGrowth), epsYearAgo: num(t.earningsEstimateYearAgoEps),
    revenue: num(t.revenueEstimateAvg), revenueLow: num(t.revenueEstimateLow), revenueHigh: num(t.revenueEstimateHigh), revenueN: num(t.revenueEstimateNumberOfAnalysts), revenueGrowth: pct(t.revenueEstimateGrowth),
    eps30: num(t.epsTrend30daysAgo), eps90: num(t.epsTrend90daysAgo), up30: num(t.epsRevisionsUpLast30days), down30: num(t.epsRevisionsDownLast30days),
  })).filter((t) => t.end && (ok(t.eps) || ok(t.revenue)));

  const insider = list(j.InsiderTransactions).filter((x) => /^[PS]$/.test(String(x?.transactionCode || '')) && dayOf(x.transactionDate || x.date) >= addDays(today, -183))
    .reduce((a, x) => { const k = x.transactionCode === 'P' ? 'buys' : 'sells'; a[k].n++; a[k].value += (num(x.transactionAmount) || 0) * (num(x.transactionPrice) || 0); return a; }, { buys: { n: 0, value: 0 }, sells: { n: 0, value: 0 } });
  const R = j.AnalystRatings && typeof j.AnalystRatings === 'object' ? j.AnalystRatings : {};
  const ratings = ok(num(R.StrongBuy)) || ok(num(R.Buy)) ? { buy: (num(R.StrongBuy) || 0) + (num(R.Buy) || 0), hold: num(R.Hold) || 0, sell: (num(R.Sell) || 0) + (num(R.StrongSell) || 0) } : null;

  return {
    source: 'EODHD',
    currency: list(fin.Income_Statement?.yearly)[0]?.currency_symbol || list(fin.Balance_Sheet?.yearly)[0]?.currency_symbol || G.CurrencyCode || '',
    annual: rows('yearly'), quarterly: rows('quarterly'),
    estimates: trend,
    epsHistory: list(E.History).map((x) => clean({ end: dayOf(x.date), report: dayOf(x.reportDate), eps: num(x.epsActual), est: num(x.epsEstimate), surprisePct: num(x.surprisePercent) })).filter((x) => x.end && ok(x.eps)),
    profile: clean({
      name: text(G.Name, 80), about: text(G.Description, 1800), sector: text(G.Sector || G.GicSector, 60), industry: text(G.Industry || G.GicSubIndustry, 80), country: text(G.CountryName || G.AddressData?.Country, 40),
      employees: num(G.FullTimeEmployees), website: text(G.WebURL, 120), isin: text(G.ISIN, 12), yearEnd: text(G.FiscalYearEnd, 12), ipo: dayOf(G.IPODate), primary: text(G.PrimaryTicker, 20),
      officers: list(G.Officers).slice(0, 4).map((o) => ({ name: text(o.Name, 60), title: text(o.Title, 90) })).filter((o) => o.name), updated: dayOf(G.UpdatedAt),
    }),
    stats: clean({
      listing: G.CurrencyCode || '', marketCap: num(H.MarketCapitalization), sharesNow: num(S.SharesOutstanding), beta: num(T.Beta), high52: num(T['52WeekHigh']), low52: num(T['52WeekLow']),
      insidersPct: num(S.PercentInsiders), institutionsPct: num(S.PercentInstitutions), shortPct: num(S.ShortPercentFloat) !== undefined ? num(S.ShortPercentFloat) * 100 : undefined,
      target: first(R.TargetPrice, H.WallStreetTargetPrice), pe: first(H.PERatio, V.TrailingPE), forwardPe: num(V.ForwardPE) || undefined,
      dividendRate: num(D.ForwardAnnualDividendRate), dividendYield: pct(first(D.ForwardAnnualDividendYield, H.DividendYield)), exDividend: dayOf(D.ExDividendDate),
    }),
    insider: insider.buys.n || insider.sells.n ? insider : null,
    ratings,
    holders: list(j.Holders?.Institutions).slice(0, 6).map((h) => clean({ name: text(h.name, 60), pct: num(h.totalShares), change: num(h.change_p) })).filter((h) => h.name && ok(h.pct)),
  };
}

// ------------------------------------------------------------------ Yahoo

/** Yahoo fundamentals time series: our field -> Yahoo's name (with the prefix annual/quarterly). */
const YAHOO_FIELDS = {
  revenue: ['TotalRevenue', 'OperatingRevenue'], grossProfit: ['GrossProfit'], operatingIncome: ['OperatingIncome', 'TotalOperatingIncomeAsReported', 'EBIT'], ebitda: ['EBITDA', 'NormalizedEBITDA'],
  netIncome: ['NetIncomeCommonStockholders', 'NetIncome'], pretax: ['PretaxIncome'], tax: ['TaxProvision'], interest: ['InterestExpense'], rnd: ['ResearchAndDevelopment'], da: ['ReconciledDepreciation', 'DepreciationAndAmortization'],
  ocf: ['OperatingCashFlow'], capex: ['CapitalExpenditure'], fcf: ['FreeCashFlow'], dividends: ['CashDividendsPaid', 'CommonStockDividendPaid'], buyback: ['RepurchaseOfCapitalStock'], sbc: ['StockBasedCompensation'],
  cash: ['CashCashEquivalentsAndShortTermInvestments', 'CashAndCashEquivalents'], debt: ['TotalDebt'], equity: ['StockholdersEquity', 'CommonStockEquity'], assets: ['TotalAssets'], currentAssets: ['CurrentAssets'], currentLiabilities: ['CurrentLiabilities'],
  inventory: ['Inventory'], receivables: ['AccountsReceivable', 'Receivables'], goodwill: ['Goodwill'], intangibles: ['OtherIntangibleAssets'], shares: ['OrdinarySharesNumber', 'ShareIssued'],
};
const YAHOO_TYPES = [...new Set(Object.values(YAHOO_FIELDS).flat())];
const SPENT = new Set(['capex', 'dividends', 'interest', 'rnd', 'sbc']);

/** Answers of Yahoo's fundamentals-timeseries (annual and quarterly) -> dossier part. */
function fromYahooSeries(...answers) {
  const values = { annual: new Map(), quarterly: new Map() };
  let currency = '';
  for (const j of answers) {
    for (const res of j?.timeseries?.result || []) {
      const type = res?.meta?.type?.[0] || '';
      const m = type.match(/^(annual|quarterly)(.+)$/);
      if (!m) continue;
      for (const x of res[type] || []) {
        const end = dayOf(x?.asOfDate), v = num(x?.reportedValue?.raw);
        if (!end || v === undefined) continue;
        if (!currency && x.currencyCode) currency = x.currencyCode;
        const by = values[m[1]];
        if (!by.has(end)) by.set(end, {});
        by.get(end)[m[2]] = v;
      }
    }
  }
  const rows = (by) => [...by.entries()].map(([end, raw]) => {
    const r = { end };
    for (const [k, names] of Object.entries(YAHOO_FIELDS)) {
      const v = names.map((n) => raw[n]).find((x) => x !== undefined);
      if (v !== undefined) r[k] = SPENT.has(k) ? Math.abs(v) : k === 'buyback' ? -v : v;
    }
    return complete(r);
  }).filter((r) => ok(r.revenue) || ok(r.netIncome));
  const annual = rows(values.annual), quarterly = rows(values.quarterly);
  return annual.length || quarterly.length ? { source: 'Yahoo', currency, annual, quarterly } : null;
}

/** Yahoo quoteSummary (assetProfile, financialData, defaultKeyStatistics, summaryDetail, earningsTrend, earningsHistory) -> dossier part. */
function fromYahooSummary(res) {
  if (!res) return null;
  const raw = (x) => (x && typeof x === 'object' ? num(x.raw) : num(x));
  const pc = (x) => { const r = raw(x); return r === undefined ? undefined : r * 100; };
  const ap = res.assetProfile || {}, fd = res.financialData || {}, ks = res.defaultKeyStatistics || {}, sd = res.summaryDetail || {};
  const estimates = (res.earningsTrend?.trend || []).filter((t) => /^(0|\+1)[qy]$/.test(String(t.period))).map((t) => {
    const e = t.earningsEstimate || {}, r = t.revenueEstimate || {}, tr = t.epsTrend || {}, rv = t.epsRevisions || {};
    return clean({
      end: dayOf(t.endDate), kind: String(t.period).slice(-1), period: String(t.period),
      eps: raw(e.avg), epsLow: raw(e.low), epsHigh: raw(e.high), epsN: raw(e.numberOfAnalysts), epsGrowth: pc(e.growth), epsYearAgo: raw(e.yearAgoEps),
      revenue: raw(r.avg), revenueLow: raw(r.low), revenueHigh: raw(r.high), revenueN: raw(r.numberOfAnalysts), revenueGrowth: pc(r.growth),
      eps30: raw(tr['30daysAgo']), eps90: raw(tr['90daysAgo']), up30: raw(rv.upLast30days), down30: raw(rv.downLast30days),
    });
  }).filter((t) => ok(t.eps) || ok(t.revenue));
  const epsHistory = (res.earningsHistory?.history || []).map((x) => {
    const q = raw(x.quarter);
    return clean({ end: q ? new Date(q * 1000).toISOString().slice(0, 10) : '', eps: raw(x.epsActual), est: raw(x.epsEstimate), surprisePct: pc(x.surprisePercent) });
  }).filter((x) => x.end && ok(x.eps));
  return {
    source: 'Yahoo', currency: fd.financialCurrency || '', annual: [], quarterly: [], estimates, epsHistory,
    profile: clean({
      about: text(ap.longBusinessSummary, 1800), sector: text(ap.sector, 60), industry: text(ap.industry, 80), country: text(ap.country, 40), employees: num(ap.fullTimeEmployees), website: text(ap.website, 120),
      officers: list(ap.companyOfficers).slice(0, 4).map((o) => ({ name: text(o.name, 60), title: text(o.title, 90) })).filter((o) => o.name),
    }),
    stats: clean({
      listing: sd.currency || '', marketCap: raw(sd.marketCap), sharesNow: raw(ks.impliedSharesOutstanding) || raw(ks.sharesOutstanding), beta: raw(sd.beta) ?? raw(ks.beta), high52: raw(sd.fiftyTwoWeekHigh), low52: raw(sd.fiftyTwoWeekLow),
      insidersPct: pc(ks.heldPercentInsiders), institutionsPct: pc(ks.heldPercentInstitutions), shortPct: pc(ks.shortPercentOfFloat),
      target: raw(fd.targetMeanPrice), targetLow: raw(fd.targetLowPrice), targetHigh: raw(fd.targetHighPrice), pe: raw(sd.trailingPE), forwardPe: raw(sd.forwardPE) ?? raw(ks.forwardPE),
      dividendRate: raw(sd.dividendRate), dividendYield: pc(sd.dividendYield), exDividend: raw(sd.exDividendDate) ? new Date(raw(sd.exDividendDate) * 1000).toISOString().slice(0, 10) : '',
    }),
  };
}

// ------------------------------------------------------------------ putting parts together

const FINANCIAL = /\bbank|insur|versicher|reinsur|mortgage|savings|thrift|investment managers|capital markets|financial conglomerates|asset management/i;
const isFinancial = (p = {}) => FINANCIAL.test(p.industry || '') && !/data|exchange|software/i.test(p.industry || '');

const SPLITS = [2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 40, 50, 100];

/**
 * Factors a figure from `day` may need to count in today's shares. A later report often states an
 * older figure again after one split but before the next, so every step counts:
 * splits 7:1 (2014) and 4:1 (2020) give [1, 4, 28] for a figure from 2012.
 * @param {[string, number][]} splits  [day, new shares per old share]
 */
function splitOptions(day, splits) {
  const later = (splits || []).filter(([d, f]) => d > day && f > 0 && f !== 1).sort((a, b) => b[0].localeCompare(a[0]));
  const out = [1];
  for (const [, f] of later) out.push(out[out.length - 1] * f);
  return out;
}
const nearest = (options, value, target) => options.reduce((best, o) => (Math.abs(Math.log((value * o) / target)) < Math.abs(Math.log((value * best) / target)) ? o : best), options[0]);

/** Without known splits: a jump that looks like a split counts as one, unless the balance sheet grew with it (a merger). */
function guessSplits(rows) {
  let f = 1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], newer = rows[i - 1];
    if (!ok(r.shares) || r.shares <= 0) continue;
    if (newer && ok(newer.shares) && newer.shares > 0) {
      const jump = newer.shares / (r.shares * f);
      const grown = ok(newer.assets) && ok(r.assets) && r.assets > 0 ? newer.assets / r.assets : 1;
      const hit = SPLITS.find((x) => Math.abs(jump / x - 1) < 0.12) || (jump < 0.6 && SPLITS.find((x) => Math.abs(jump * x - 1) < 0.12));
      if (hit && grown < 1 + 0.35 * (hit - 1)) f *= jump > 1 ? hit : 1 / hit;
    }
    r.shares *= f;
  }
  return rows;
}

/** Share counts of older reports in today's shares. `splits` undefined = unknown, [] = there were none. */
function adjustSplits(rows, splits) {
  if (!Array.isArray(splits)) return guessSplits(rows);
  let ref;
  for (const r of rows) {
    if (!ok(r.shares) || r.shares <= 0) continue;
    const options = splitOptions(r.end, splits);
    if (options.length > 1 && ref) r.shares *= nearest(options, r.shares, ref);
    ref = r.shares;
  }
  return rows;
}

/** Results per share (reported against the estimate) in today's shares, held against net income per share. */
function adjustEps(list, rows, splits) {
  if (!Array.isArray(splits) || !splits.length) return list;
  const calc = new Map(rows.filter((r) => ok(r.netIncome) && r.shares > 0).map((r) => [r.end, r.netIncome / r.shares]));
  let last = 1;
  return list.map((x) => {
    const options = splitOptions(x.end, splits);
    if (options.length < 2) return x;
    const c = calc.get(x.end), eps = x.eps ?? x.epsAdj;
    // the price per share falls with a split: divide where shares are multiplied
    if (ok(c) && c > 0 && eps > 0) last = 1 / nearest(options.map((o) => 1 / o), eps, c);
    else if (!options.includes(last)) last = 1;
    if (last === 1) return x;
    return clean({ ...x, eps: ok(x.eps) ? x.eps / last : undefined, est: ok(x.est) ? x.est / last : undefined, epsAdj: ok(x.epsAdj) ? x.epsAdj / last : undefined });
  });
}

/** Reports per year: 4, 2 or 1, from the usual distance between two report ends. */
function reportsPerYear(rows) {
  const gaps = rows.slice(0, 12).map((r, i) => (rows[i + 1] ? gap(r.end, rows[i + 1].end) : 0)).filter((g) => g > 20).sort((a, b) => a - b);
  if (!gaps.length) return 0;
  const m = gaps[Math.floor(gaps.length / 2)];
  return m <= 120 ? 4 : m <= 230 ? 2 : 1;
}

const byEnd = (a, b) => b.end.localeCompare(a.end);

/**
 * Companies that report twice a year sometimes come as four quarters with the half simply cut in
 * two. Such pairs are put together again; a year cut into four equal parts gives no quarters at all.
 * @returns {{rows: object[], even: ''|'half'|'year'}}
 */
function mergeEven(rows) {
  const same = (a, b) => a && b && ok(a.revenue) && a.revenue === b.revenue && a.netIncome === b.netIncome;
  const test = rows.slice(0, 8);
  if (test.length < 8) return { rows, even: '' };
  if (same(test[0], test[1]) && same(test[1], test[2]) && same(test[2], test[3])) return { rows: [], even: 'year' };
  const start = same(test[0], test[1]) ? 0 : same(test[1], test[2]) ? 1 : -1;
  if (start < 0) return { rows, even: '' };
  let pairs = 0;
  for (let i = start; i + 1 < 8; i += 2) if (same(test[i], test[i + 1])) pairs++;
  if (pairs < 3) return { rows, even: '' };
  const out = [];
  for (let i = start; i + 1 < rows.length; i += 2) {
    const [b, a] = [rows[i], rows[i + 1]];
    const r = { ...b };
    for (const k of FLOWS) r[k] = ok(a[k]) && ok(b[k]) ? a[k] + b[k] : undefined;
    out.push(clean(r));
  }
  return { rows: out, even: 'half' };
}

/** Several partial records -> one dossier; earlier parts win. */
function assemble(parts, { symbol = '', name = '' } = {}) {
  const all = (parts || []).filter(Boolean);
  if (!all.length) return null;
  const score = (p) => (p.annual?.length || 0) + (p.quarterly?.length || 0) / 4;
  const st = all.find((p) => (p.annual || []).length >= 3) || [...all].sort((a, b) => score(b) - score(a)).find((p) => score(p) > 0) || null;
  const est = all.find((p) => (p.estimates || []).some((t) => ok(t.revenue) || ok(t.eps)));
  const eps = [...all].sort((a, b) => (b.epsHistory?.length || 0) - (a.epsHistory?.length || 0)).find((p) => p.epsHistory?.length);
  const merge = (k) => Object.assign({}, ...[...all].reverse().map((p) => p[k] || {}));
  const profile = merge('profile');
  const stats = merge('stats');
  // prices per share only make sense together with the currency they came in
  const main = all.find((p) => p.stats && Object.keys(p.stats).length > 2);
  if (main) for (const k of ['listing', 'marketCap', 'high52', 'low52', 'target', 'targetLow', 'targetHigh', 'dividendRate']) { if (main.stats[k] !== undefined) stats[k] = main.stats[k]; else delete stats[k]; }
  const copy = (rows, n) => [...(rows || [])].sort(byEnd).slice(0, n).map((r) => ({ ...r }));
  const annual = copy(st?.annual, MAX_YEARS);
  const { rows: quarterly, even } = mergeEven(copy(st?.quarterly, MAX_QUARTERS));
  const per = reportsPerYear(quarterly);
  const published = (rows, lag) => { for (const r of rows) if (!isDay(r.known) || r.known < r.end) r.known = addDays(r.end, lag); };
  published(quarterly, per === 2 ? 70 : 50);
  published(annual, 80);
  const last = annual[0]?.end || quarterly[0]?.end || '';
  const d = {
    v: 1, symbol, currency: st?.currency || all.map((p) => p.currency).find(Boolean) || '',
    annual, quarterly, perYear: per, even,
    estimates: (est?.estimates || []).filter((t) => t.end ? t.end > (t.kind === 'y' ? last : quarterly[0]?.end || last) : true).sort((a, b) => String(a.end).localeCompare(String(b.end))),
    epsHistory: (eps?.epsHistory || []).slice().sort(byEnd).slice(0, MAX_QUARTERS),
    profile: { ...profile, name: name || profile.name || symbol }, stats,
    insider: all.map((p) => p.insider).find(Boolean) || null, ratings: all.map((p) => p.ratings).find(Boolean) || null, holders: all.map((p) => p.holders).find((h) => h?.length) || [],
    sources: clean({ statements: st?.source, estimates: est?.source, results: eps?.source, profile: all.find((p) => p.profile?.about)?.source }),
  };
  d.financial = isFinancial(profile);
  return d;
}

/** Enough statements for charts and rules. */
const hasStatements = (d) => Boolean(d && ((d.annual || []).length >= 2 || (d.quarterly || []).length >= 5));

// ------------------------------------------------------------------ derived figures

const ratio = (a, b) => (ok(a) && ok(b) && b !== 0 ? a / b : undefined);
const share = (a, b) => { const r = ratio(a, b); return r === undefined ? undefined : r * 100; };
const mean = (a, b) => (ok(a) && ok(b) ? (a + b) / 2 : a);

/** Figures of one row covering twelve months; `prev` is the row a year earlier. */
function ratios(r, prev) {
  const taxRate = ok(r.tax) && ok(r.pretax) && r.pretax > 0 ? Math.max(0, Math.min(0.35, r.tax / r.pretax)) : 0.25;
  const netDebt = ok(r.debt) && ok(r.cash) ? r.debt - r.cash : undefined;
  const capital = (x) => (x && ok(x.equity) && ok(x.debt) && ok(x.cash) ? x.equity + x.debt - x.cash : undefined);
  const ic = mean(capital(r), capital(prev));
  const eq = mean(r.equity, prev?.equity);
  return clean({
    grossMargin: share(r.grossProfit, r.revenue), operatingMargin: share(r.operatingIncome, r.revenue), netMargin: share(r.netIncome, r.revenue), fcfMargin: share(r.fcf, r.revenue), rndShare: share(r.rnd, r.revenue),
    netDebt, netDebtEbitda: ok(netDebt) && ok(r.ebitda) && r.ebitda > 0 ? netDebt / r.ebitda : undefined,
    interestCover: ok(r.interest) && r.interest > 0 ? ratio(r.operatingIncome, r.interest) : undefined,
    currentRatio: ratio(r.currentAssets, r.currentLiabilities), equityRatio: share(r.equity, r.assets), debtToEquity: ok(r.equity) && r.equity > 0 ? ratio(r.debt, r.equity) : undefined,
    roe: ok(eq) && eq > 0 ? share(r.netIncome, eq) : undefined, roic: ok(ic) && ic > 0 && ok(r.operatingIncome) ? ((r.operatingIncome * (1 - taxRate)) / ic) * 100 : undefined,
    cashConversion: ok(r.netIncome) && r.netIncome > 0 ? share(r.fcf, r.netIncome) : undefined, payoutFcf: ok(r.fcf) && r.fcf > 0 ? share(r.dividends, r.fcf) : undefined,
    eps: ratio(r.netIncome, r.shares), fcfPerShare: ratio(r.fcf, r.shares), bookPerShare: ratio(r.equity, r.shares),
  });
}

/** Change against the year before in percent; a loss in the base year gives no figure. */
const change = (a, b) => (ok(a) && ok(b) && b > 0 ? (a / b - 1) * 100 : undefined);

/**
 * Twelve-month rows, one per report, newest first. At the end of a business year the annual
 * accounts count, in between the sum of the last reports.
 */
function ttmRows(d) {
  const q = d.quarterly || [], n = d.perYear;
  const year = new Map((d.annual || []).map((r) => [r.end, r]));
  const out = [];
  if (n === 4 || n === 2) {
    for (let i = 0; i + n <= q.length; i++) {
      const span = gap(q[i].end, q[i + n - 1].end);
      const want = (365 * (n - 1)) / n;
      const y = year.get(q[i].end);
      if (Math.abs(span - want) > 40 && !y) continue;
      const r = { end: q[i].end, known: q[i].known };
      for (const k of FLOWS) {
        const v = q.slice(i, i + n).map((x) => x[k]);
        r[k] = y && ok(y[k]) ? y[k] : v.every(ok) ? v.reduce((a, b) => a + b, 0) : undefined;
      }
      for (const k of LEVELS) r[k] = q[i][k] ?? y?.[k];
      out.push(clean(r));
    }
  }
  if (!out.length) return (d.annual || []).map((r) => ({ ...r, yearly: true }));
  // a year-end report can be there before the matching quarter
  const lastYear = d.annual?.[0];
  if (lastYear && lastYear.end > out[0].end) out.unshift({ ...lastYear, yearly: true });
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const quarterLabel = (end) => `${MONTHS[Number(end.slice(5, 7)) - 1]} ${end.slice(2, 4)}`;

/** Rows in today's shares; the dossier itself keeps the figures as reported. */
function comparable(d, splits) {
  const quarterly = adjustSplits((d.quarterly || []).map((r) => ({ ...r })), splits);
  const annual = adjustSplits((d.annual || []).map((r) => ({ ...r })), splits);
  const known = Array.isArray(splits) && splits.length > 0;
  return {
    ...d, quarterly,
    annual: known ? adjustEps(annual, annual, splits) : annual,
    epsHistory: known ? adjustEps(d.epsHistory || [], quarterly, splits) : d.epsHistory || [],
  };
}

/**
 * Are the results per share in the reporting currency? For some foreign listings the estimates come
 * in the currency of the listing while the accounts are in another one. @returns {boolean}
 */
function epsFits(d) {
  const calc = new Map((d.quarterly || []).filter((r) => ok(r.netIncome) && r.shares > 0).map((r) => [r.end, r.netIncome / r.shares]));
  const ratios = (d.epsHistory || []).slice(0, 12).map((x) => (calc.get(x.end) > 0 && x.eps > 0 ? x.eps / calc.get(x.end) : undefined)).filter(ok);
  if (ratios.length < 3) return true;
  const m = median(ratios);
  return m > 0.55 && m < 2.6;
}

/**
 * All rows with their derived figures, ready for charts, rules and tables.
 * @param {{splits?: [string, number][]}} o  share splits [day, factor]; leave out if unknown
 */
function analyse(raw, { splits } = {}) {
  const d = comparable(raw, splits);
  if (!epsFits(d)) { d.epsHistory = []; d.annual = d.annual.map(({ epsAdj, ...r }) => r); }
  const withYear = (rows, step) => rows.map((r, i) => {
    const p = rows[i + step];
    const prev = p && Math.abs(gap(r.end, p.end) - 365) < 45 ? p : undefined;
    return { ...r, ...ratios(r, prev), revenueYoY: change(r.revenue, prev?.revenue), netIncomeYoY: change(r.netIncome, prev?.netIncome), fcfYoY: change(r.fcf, prev?.fcf) };
  });
  const years = withYear(d.annual || [], 1).map((r) => ({ ...r, label: r.end.slice(0, 4) }));
  const n = d.perYear || 4;
  const adj = new Map((d.epsHistory || []).map((x) => [x.end, x]));
  const quarters = (d.quarterly || []).map((r, i) => {
    const p = d.quarterly[i + n];
    const prev = p && Math.abs(gap(r.end, p.end) - 365) < 45 ? p : undefined;
    const x = ratios(r);
    // returns and debt multiples of a single quarter would be misleading
    for (const k of ['roe', 'roic', 'netDebtEbitda', 'eps', 'fcfPerShare']) delete x[k];
    return { ...r, ...x, eps: ratio(r.netIncome, r.shares), epsAdj: adj.get(r.end)?.eps, label: quarterLabel(r.end), revenueYoY: change(r.revenue, prev?.revenue), netIncomeYoY: change(r.netIncome, prev?.netIncome), fcfYoY: change(r.fcf, prev?.fcf) };
  });
  const sums = ttmRows(d);
  const step = sums[0]?.yearly || !d.perYear || d.perYear === 1 ? 1 : d.perYear;
  const ttm = withYear(sums, step).map((r) => {
    // sources with only a few quarters: at the end of a business year the year before still compares
    if (!ok(r.revenueYoY)) { const y = years.find((x) => Math.abs(gap(r.end, x.end) - 365) < 45); if (y) r = { ...r, revenueYoY: change(r.revenue, y.revenue), netIncomeYoY: change(r.netIncome, y.netIncome), fcfYoY: change(r.fcf, y.fcf) }; }
    const four = (d.epsHistory || []).filter((x) => x.end <= r.end).slice(0, n);
    const full = !r.yearly && four.length === n && gap(r.end, four[n - 1].end) < 330 && four.every((x) => ok(x.eps));
    return { ...r, label: quarterLabel(r.end), epsAdj: full ? four.reduce((a, x) => a + x.eps, 0) : r.epsAdj };
  });
  return { years, quarters, ttm, now: ttm[0] || years[0] || null, epsHistory: d.epsHistory, epsFits: d.epsHistory.length > 0 || !(raw.epsHistory || []).length };
}

/** Growth per year between the newest row and the one `n` years before (or the oldest within reach, at least 2 years). */
function cagr(years, key, n = 5) {
  const a = years[0]?.[key];
  for (let k = Math.min(n, years.length - 1); k >= 2; k--) {
    const b = years[k]?.[key];
    if (ok(a) && ok(b) && a > 0 && b > 0) return { value: ((a / b) ** (1 / k) - 1) * 100, years: k };
  }
  return null;
}

/** Median of the finite values, undefined below `min` values. */
function median(xs, min = 1) {
  const v = xs.filter(ok).sort((a, b) => a - b);
  if (v.length < min) return undefined;
  const k = Math.floor(v.length / 2);
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
}

/**
 * Does the data set hold together? Compares the reports of a year with its annual accounts and
 * says what limits the evaluation. @returns {{level:'info'|'warn', text:string}[]}
 */
function dataNotes(d, a, { quoteCurrency } = {}) {
  const out = [];
  const big = (v) => fmtBig(v, d.currency);
  const n = d.perYear;
  if (n === 4 || n === 2) {
    const bad = {};
    for (const y of (d.annual || []).slice(0, 5)) {
      const i = d.quarterly.findIndex((q) => q.end === y.end);
      if (i < 0 || i + n > d.quarterly.length) continue;
      for (const [k, label, tol] of [['revenue', 'Umsatz', 0.02], ['netIncome', 'Gewinn', 0.05], ['fcf', 'Freier Cashflow', 0.15]]) {
        const parts = d.quarterly.slice(i, i + n).map((q) => q[k]);
        if (!ok(y[k]) || !parts.every(ok)) continue;
        const sum = parts.reduce((s, v) => s + v, 0);
        if (Math.abs(sum - y[k]) > Math.max(Math.abs(y[k]) * tol, Math.abs(y.revenue || 0) * 0.005)) (bad[k] ||= { label, rows: [] }).rows.push({ year: y.end.slice(0, 4), sum, year1: y[k] });
      }
    }
    for (const b of Object.values(bad)) {
      const x = b.rows[0];
      out.push({ level: 'warn', text: `${b.label}: Die Zwischenberichte ergeben für ${x.year} zusammen ${big(x.sum)}, der Jahresabschluss sagt ${big(x.year1)}${b.rows.length > 1 ? ` (auch ${b.rows.slice(1).map((r) => r.year).join(', ')} passen nicht)` : ''}. Für ganze Jahre zählt hier der Jahresabschluss.` });
    }
  }
  if (n === 2) out.push({ level: 'info', text: 'Das Unternehmen meldet halbjährlich, deshalb gibt es nur zwei Werte pro Jahr.' });
  if (d.even === 'year') out.push({ level: 'info', text: 'Die Quelle hat nur Jahreszahlen und teilt sie gleichmäßig auf vier Quartale auf. Depotwatch zeigt deshalb nur ganze Jahre.' });
  const last = d.quarterly?.[0]?.end || d.annual?.[0]?.end;
  const age = last ? gap(new Date().toISOString().slice(0, 10), last) : 0;
  if (age > (n === 4 ? 175 : n === 2 ? 290 : 470)) out.push({ level: 'warn', text: `Die neuesten Zahlen reichen nur bis ${last.split('-').reverse().join('.')}. Womöglich fehlt der letzte Bericht.` });
  if ((d.annual || []).length && d.annual.length < 6) out.push({ level: 'info', text: `Nur ${d.annual.length} Geschäftsjahre verfügbar (Quelle: ${d.sources?.statements || 'unbekannt'}). Vergleiche mit der eigenen Geschichte sind entsprechend schwach.` });
  const now = a.now;
  if (now && ok(now.epsAdj) && ok(now.eps) && now.eps > 0 && now.epsAdj / now.eps > 1.15) {
    out.push({ level: 'info', text: `Bereinigter und ausgewiesener Gewinn liegen auseinander: ${fmtNum(now.epsAdj, 2)} gegen ${fmtNum(now.eps, 2)} ${d.currency} je Aktie in zwölf Monaten. Das KGV mit ausgewiesenem Gewinn ist deshalb höher als das der Analysten.` });
  }
  if (quoteCurrency && d.currency && quoteCurrency !== d.currency) out.push({ level: 'info', text: `Die Bilanz ist in ${d.currency}, dein Kurs in ${quoteCurrency}. Bewertungen rechnen mit dem Wechselkurs des jeweiligen Tages.` });
  return out;
}

const fmtNum = (x, d = 1) => (ok(x) ? x.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d }).replace('-', '−') : '–');
const SIGN = { EUR: '€', USD: '$', GBP: '£', JPY: '¥' };
function fmtBig(x, cur = '') {
  if (!ok(x)) return '–';
  const a = Math.abs(x);
  const [v, u, dec] = a >= 1e12 ? [x / 1e12, ' Bio.', 2] : a >= 1e10 ? [x / 1e9, ' Mrd.', 1] : a >= 1e9 ? [x / 1e9, ' Mrd.', 2] : a >= 1e6 ? [x / 1e6, ' Mio.', 0] : [x, '', 0];
  return `${fmtNum(v, dec)}${u}${cur ? ' ' + (SIGN[cur] || cur) : ''}`;
}

module.exports = {
  FLOWS, LEVELS, YAHOO_TYPES, fromEodhd, fromYahooSeries, fromYahooSummary, assemble, hasStatements, analyse, ttmRows, ratios, cagr, change, median, dataNotes,
  adjustSplits, splitOptions, reportsPerYear, isFinancial, quarterLabel, fmtNum, fmtBig, gap, addDays,
};
