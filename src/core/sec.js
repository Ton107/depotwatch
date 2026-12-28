'use strict';
/**
 * Company facts of the US securities regulator (SEC EDGAR, XBRL) -> dossier part.
 *
 * The file holds every tagged number of every annual and quarterly report. A figure appears
 * again in later reports as the comparison with the year before, so the newest filing counts
 * for the value and the first one for the day it became known. Quarterly reports state the
 * cash flow only since the start of the business year: single quarters are the difference of
 * two such sums, and the fourth quarter is the year minus the first nine months.
 */
const { gap } = require('./company');

const FLOW_TAGS = {
  revenue: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'RevenuesNetOfInterestExpense', 'SalesRevenueGoodsNet', 'Revenue'],
  cost: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfSales'],
  grossProfit: ['GrossProfit'],
  operatingIncome: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
  netIncome: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'ProfitLoss'],
  pretax: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments', 'ProfitLossBeforeTax'],
  tax: ['IncomeTaxExpenseBenefit', 'IncomeTaxExpenseContinuingOperations'],
  interest: ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt', 'InterestAndDebtExpense', 'FinanceCosts'],
  rnd: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost'],
  da: ['DepreciationDepletionAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortization', 'AdjustmentsForDepreciationAndAmortisationExpense', 'DepreciationAndAmortisationExpense', 'Depreciation'],
  ocf: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations', 'CashFlowsFromUsedInOperatingActivities'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities', 'PaymentsForCapitalImprovements'],
  dividends: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends', 'DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities', 'DividendsPaidClassifiedAsFinancingActivities'],
  buyback: ['PaymentsForRepurchaseOfCommonStock', 'PaymentsToAcquireOrRedeemEntitysShares'],
  sbc: ['ShareBasedCompensation', 'AdjustmentsForSharebasedPayments'],
};
const LEVEL_TAGS = {
  cashOnly: ['CashAndCashEquivalentsAtCarryingValue', 'CashAndCashEquivalents', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'],
  cashAll: ['CashCashEquivalentsAndShortTermInvestments'],
  shortInvest: ['MarketableSecuritiesCurrent', 'ShortTermInvestments', 'AvailableForSaleSecuritiesDebtSecuritiesCurrent', 'AvailableForSaleSecuritiesCurrent', 'DebtSecuritiesCurrent'],
  debtAll: ['DebtLongtermAndShorttermCombinedAmount'],
  debtLong: ['LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongtermBorrowings'],
  debtShort: ['DebtCurrent'],
  debtLongDue: ['LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'CurrentPortionOfLongtermBorrowings'],
  borrowings: ['ShortTermBorrowings', 'CommercialPaper', 'ShorttermBorrowings'],
  debtTotalLong: ['LongTermDebt', 'Borrowings'],
  equity: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'EquityAttributableToOwnersOfParent', 'Equity'],
  assets: ['Assets'], currentAssets: ['AssetsCurrent', 'CurrentAssets'], currentLiabilities: ['LiabilitiesCurrent', 'CurrentLiabilities'],
  inventory: ['InventoryNet', 'Inventories'], receivables: ['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent', 'AccountsNotesAndLoansReceivableNetCurrent', 'TradeAndOtherCurrentReceivables'],
  goodwill: ['Goodwill'], intangibles: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet', 'IntangibleAssetsOtherThanGoodwill'],
};
const SHARE_TAGS = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'AdjustedWeightedAverageShares', 'WeightedAverageNumberOfSharesOutstandingBasic', 'WeightedAverageShares'];
const REPORT = /^(10-[KQ]|20-F|40-F|6-K|10-KT|10-QT)/;

const ok = Number.isFinite;
const isYear = (n) => n >= 340 && n <= 385;
const isQuarter = (n) => n >= 78 && n <= 104;

/** Facts of one tag: one per period, the value from the newest filing, `first` = first filing. */
function periods(units, unit) {
  const by = new Map();
  for (const f of units?.[unit] || []) {
    if (!f || !ok(Number(f.val)) || !f.end || (f.form && !REPORT.test(f.form))) continue;
    const k = `${f.start || ''}|${f.end}`;
    const old = by.get(k);
    if (!old) by.set(k, { start: f.start || '', end: f.end, val: Number(f.val), filed: f.filed || '', first: f.filed || '' });
    else {
      if ((f.filed || '') >= old.filed) { old.val = Number(f.val); old.filed = f.filed || ''; }
      if (f.filed && f.filed < old.first) old.first = f.filed;
    }
  }
  return [...by.values()].sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start));
}

/** Single quarters (end -> value) from quarterly figures and from sums since the start of the year. */
function quartersOf(list) {
  const q = new Map();
  const spans = [];
  for (const f of list) {
    if (!f.start) continue;
    const n = gap(f.end, f.start);
    if (isQuarter(n)) q.set(f.end, f.val);
    if (n >= 78 && n <= 385) spans.push({ ...f, n });
  }
  for (const s of spans) {
    if (s.n <= 104 || q.has(s.end)) continue;
    const before = spans.find((p) => Math.abs(gap(p.start, s.start)) <= 7 && Math.abs(gap(s.end, p.end) - 91) <= 14);
    if (before) { q.set(s.end, s.val - before.val); continue; }
    const inside = [...q.entries()].filter(([e]) => e < s.end && gap(e, s.start) > 60);
    if (inside.length === Math.round(s.n / 91) - 1) q.set(s.end, s.val - inside.reduce((a, [, v]) => a + v, 0));
  }
  return q;
}

/** @param {object} j  answer of data.sec.gov/api/xbrl/companyfacts */
function fromCompanyFacts(j) {
  const taxonomy = j?.facts?.['us-gaap'] && Object.keys(j.facts['us-gaap']).length >= (Object.keys(j.facts['ifrs-full'] || {}).length || 0) ? 'us-gaap' : 'ifrs-full';
  const G = j?.facts?.[taxonomy];
  if (!G) return null;
  // reporting currency: the unit with the most facts (some companies add a translation into dollars)
  const count = {};
  for (const t of ['Assets', 'NetIncomeLoss', 'ProfitLoss', 'Revenues', 'Revenue', 'StockholdersEquity', 'Equity']) for (const [u, x] of Object.entries(G[t]?.units || {})) if (/^[A-Z]{3}$/.test(u)) count[u] = (count[u] || 0) + x.length;
  const unit = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!unit) return null;

  const known = new Map(); // end -> first filing
  const get = (tag, u = unit) => {
    const list = periods(G[tag]?.units, u);
    for (const f of list) if (f.first && gap(f.first, f.end) > 5 && (!known.has(f.end) || f.first < known.get(f.end))) known.set(f.end, f.first);
    return list;
  };
  const years = {}, quarters = {}, levels = {};
  const fillMap = (into, map) => { for (const [k, v] of map) if (!into.has(k)) into.set(k, v); };
  for (const [k, tags] of Object.entries(FLOW_TAGS)) {
    years[k] = new Map();
    quarters[k] = new Map();
    for (const t of tags) {
      if (!G[t]) continue;
      const list = get(t);
      fillMap(years[k], list.filter((f) => f.start && isYear(gap(f.end, f.start))).map((f) => [f.end, f.val]));
      fillMap(quarters[k], quartersOf(list));
    }
  }
  for (const [k, tags] of Object.entries(LEVEL_TAGS)) {
    levels[k] = new Map();
    for (const t of tags) if (G[t]) fillMap(levels[k], get(t).filter((f) => !f.start).map((f) => [f.end, f.val]));
  }
  const sharesQ = new Map(), sharesY = new Map();
  for (const t of SHARE_TAGS) {
    if (!G[t]) continue;
    const list = get(t, 'shares');
    fillMap(sharesQ, list.filter((f) => f.start && isQuarter(gap(f.end, f.start))).map((f) => [f.end, f.val]));
    fillMap(sharesY, list.filter((f) => f.start && isYear(gap(f.end, f.start))).map((f) => [f.end, f.val]));
  }

  const row = (end, src) => {
    const flow = (k) => src[k].get(end);
    const at = (k) => levels[k].get(end);
    const r = { end };
    for (const k of ['revenue', 'grossProfit', 'operatingIncome', 'netIncome', 'pretax', 'tax', 'rnd', 'da', 'ocf']) if (ok(flow(k))) r[k] = flow(k);
    for (const k of ['interest', 'capex', 'dividends', 'sbc']) if (ok(flow(k))) r[k] = Math.abs(flow(k));
    if (ok(flow('buyback'))) r.buyback = flow('buyback');
    if (!ok(r.grossProfit) && ok(r.revenue) && ok(flow('cost'))) r.grossProfit = r.revenue - flow('cost');
    if (ok(r.ocf) && ok(r.capex)) r.fcf = r.ocf - r.capex;
    if (ok(r.operatingIncome) && ok(r.da)) r.ebitda = r.operatingIncome + r.da;
    const cash = at('cashAll') ?? (ok(at('cashOnly')) ? at('cashOnly') + (at('shortInvest') || 0) : undefined);
    if (ok(cash)) r.cash = cash;
    const short = at('debtShort') ?? ((at('debtLongDue') || 0) + (at('borrowings') || 0));
    const debt = at('debtAll') ?? (ok(at('debtLong')) ? at('debtLong') + short : ok(at('debtTotalLong')) ? at('debtTotalLong') + (at('borrowings') || 0) : ok(at('debtShort')) ? at('debtShort') : undefined);
    if (ok(debt)) r.debt = debt;
    for (const k of ['equity', 'assets', 'currentAssets', 'currentLiabilities', 'inventory', 'receivables', 'goodwill', 'intangibles']) if (ok(at(k))) r[k] = at(k);
    if (known.has(end) && gap(known.get(end), end) < 200) r.known = known.get(end);
    return r;
  };
  const ends = (a, b) => [...new Set([...a.keys(), ...b.keys()])].sort().reverse();
  const annual = ends(years.revenue, years.netIncome).map((e) => ({ ...row(e, years), shares: sharesY.get(e) ?? sharesQ.get(e) }));
  const quarterly = ends(quarters.revenue, quarters.netIncome).map((e) => ({ ...row(e, quarters), shares: sharesQ.get(e) ?? sharesY.get(e) }));
  for (const list of [annual, quarterly]) for (const r of list) if (!ok(r.shares)) delete r.shares;
  if (!annual.length && !quarterly.length) return null;
  return { source: 'SEC', currency: unit, annual, quarterly, estimates: [], epsHistory: [], profile: { name: j.entityName || '' }, stats: {} };
}

/** company_tickers.json -> { TICKER: cik } */
function tickerMap(j) {
  const out = {};
  for (const x of Object.values(j || {})) if (x?.ticker && x.cik_str) out[String(x.ticker).toUpperCase()] = Number(x.cik_str);
  return out;
}

module.exports = { fromCompanyFacts, tickerMap, quartersOf, periods };
