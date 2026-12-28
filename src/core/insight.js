'use strict';
/**
 * Puts the pieces together: dossier + prices + assumptions -> everything the pages, the journal,
 * the table and Claude need about one company.
 */
const C = require('./company');
const V = require('./valuation');
const Q = require('./quality');

const ok = Number.isFinite;

/**
 * @param {object} p
 *   d dossier · splits · prices [[day, close]] in the listing currency · fx (day) => rate ·
 *   price, marketCap · quote currency of the listing · dcf {margin, rate, terminal} ·
 *   scenarios {bear, base, bull} saved by the user · weights · criteria · picture
 */
function build({ d, splits, prices, fx, price, marketCap, quote, dcf: dcfOpt, scenarios, weights, criteria, picture, today }) {
  const a = C.analyse(d, { splits });
  const v = V.valuation({ d, a, prices, fx, price, marketCap, today });
  const dcf = V.reverseDcf(v, d, a, dcfOpt || {});
  const defaults = V.scenarioDefaults(v, d, a);
  const set = V.cleanScenarios(scenarios) || defaults;
  const scen = V.scenarios(v, d, a, set, { rate: dcf?.rate, weights });
  const c = { d, a, v, dcf, scen, picture };
  c.scenarioDefaults = defaults;
  c.ranges = V.ranges(v, d, a, scen);
  c.figures = Q.flat(c);
  c.check = Q.check(c);
  c.fscore = Q.fscore(d, a);
  c.criteria = Q.criteria(c.figures, criteria?.length ? criteria : Q.DEFAULT_CRITERIA);
  c.notes = C.dataNotes(d, a, { quoteCurrency: quote });
  c.sentences = V.sentences(v, d, a, dcf);
  c.meta = { currency: d.currency, quote, end: a.now?.end || '' };
  return c;
}

const KEEP = ['end', 'label', 'known', 'revenue', 'grossProfit', 'operatingIncome', 'ebitda', 'netIncome', 'ocf', 'capex', 'fcf', 'dividends', 'buyback', 'sbc', 'rnd', 'cash', 'debt', 'equity', 'assets', 'inventory', 'receivables', 'goodwill', 'shares',
  'grossMargin', 'operatingMargin', 'netMargin', 'fcfMargin', 'rndShare', 'netDebt', 'netDebtEbitda', 'interestCover', 'currentRatio', 'equityRatio', 'roe', 'roic', 'cashConversion', 'eps', 'epsAdj', 'fcfPerShare', 'bookPerShare', 'revenueYoY', 'netIncomeYoY', 'fcfYoY'];
const short = (v) => (typeof v === 'number' ? (Math.abs(v) >= 1e6 ? Math.round(v) : Math.round(v * 1e4) / 1e4) : v);
const rows = (list, n) => (list || []).slice(0, n).map((r) => Object.fromEntries(KEEP.filter((k) => r[k] !== undefined).map((k) => [k, short(r[k])])));

/** What the window gets: rounded, without what it does not show. */
function forUi(c) {
  const { d, a, v } = c;
  return {
    currency: d.currency, financial: d.financial, perYear: d.perYear, growthYears: C.cagr(a.years, 'revenue', 5)?.years || 0, profile: d.profile, stats: d.stats, sources: d.sources, ratings: d.ratings, holders: d.holders || [], estimates: d.estimates, epsHistory: (a.epsHistory || []).slice(0, 20),
    years: rows(a.years, 16), quarters: rows(a.quarters, 24), ttm: rows(a.ttm, 45),
    v, dcf: c.dcf, scen: c.scen, scenarioDefaults: c.scenarioDefaults, ranges: c.ranges, figures: c.figures, check: c.check, fscore: c.fscore, criteria: c.criteria, notes: c.notes, sentences: c.sentences, picture: c.picture || null,
  };
}

/** One line of the table with all companies. */
function tableRow(c) {
  return {
    currency: c.d.currency, financial: c.d.financial, sector: c.d.profile?.sector || '', industry: c.d.profile?.industry || '', end: c.a.now?.end || '', figures: c.figures,
    check: { good: c.check.good, total: c.check.total, warn: c.check.counts.warn, bad: c.check.counts.bad, sections: c.check.sections.map((s) => ({ id: s.id, label: s.label, status: s.status })) },
    criteria: { pass: c.criteria.pass, known: c.criteria.known, total: c.criteria.total, failed: c.criteria.items.filter((x) => x.ok === false).map((x) => x.label) }, fscore: c.fscore ? c.fscore.score : null, basis: c.v?.basis || '', lead: c.v?.lead || '',
    spark: (c.a.years || []).slice(0, 8).map((y) => (ok(y.revenue) ? Math.round(y.revenue) : null)).reverse(),
  };
}

module.exports = { build, forUi, tableRow };
