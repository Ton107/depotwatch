'use strict';
/**
 * Company figures for the thesis and the journal: margins, growth, valuation, the last
 * quarters, the median of the same industry, and a plain digest of the last results.
 *
 * Sources: TradingView screener (figures, quarter history, industry peers) and, where
 * reachable, Yahoo quoteSummary (earnings per share vs. estimate for the last quarters,
 * estimates for the next ones). Percentages are kept as percent numbers (12.5 = 12.5 %).
 */

// one request; unknown columns are dropped by the scanner helper (it halves on HTTP 400)
const TV_FUND = [
  'sector', 'industry', 'market_cap_basic', 'fundamental_currency_code',
  'price_earnings_ttm', 'price_earnings_forward_fy', 'price_sales_ratio', 'price_revenue_ttm',
  'gross_margin', 'gross_margin_ttm', 'operating_margin', 'operating_margin_ttm', 'after_tax_margin', 'net_margin_ttm', 'net_margin',
  'free_cash_flow_margin_ttm', 'return_on_equity', 'debt_to_equity',
  'total_revenue_yoy_growth_ttm', 'total_revenue_yoy_growth_fq',
  'earnings_per_share_diluted_yoy_growth_ttm', 'earnings_per_share_diluted_yoy_growth_fq',
  'dividend_yield_recent',
  'total_revenue_fq', 'total_revenue_fq_h', 'gross_profit_fq_h', 'net_income_fq_h', 'earnings_per_share_diluted_fq_h',
  'fiscal_period_end_fq', 'most_recent_quarter_date',
  'price_target_average', 'recommendation_buy', 'recommendation_hold', 'recommendation_sell', 'recommendation_total',
  'earnings_per_share_forecast_next_fq', 'revenue_forecast_next_fq',
];
// for the industry median: a lighter set
const TV_PEER = [
  'name', 'market_cap_basic', 'gross_margin', 'operating_margin', 'after_tax_margin', 'net_margin_ttm', 'free_cash_flow_margin_ttm',
  'return_on_equity', 'debt_to_equity', 'total_revenue_yoy_growth_ttm', 'earnings_per_share_diluted_yoy_growth_ttm',
  'price_earnings_ttm', 'price_earnings_forward_fy', 'price_sales_ratio', 'dividend_yield_recent',
];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const first = (...xs) => xs.map(num).find((x) => x !== undefined);
const tsMs = (v) => { const n = num(v); return n && n > 0 ? (n < 1e11 ? n * 1000 : n) : undefined; };
const pctOf = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (a / b) * 100 : undefined);
const growth = (now, before) => (Number.isFinite(now) && Number.isFinite(before) && before > 0 ? (now / before - 1) * 100 : undefined);

/** Metrics that are compared with the industry, with the direction that reads as "stronger". */
const METRICS = [
  { id: 'revenueGrowth', label: 'Umsatzwachstum (12 Monate)', group: 'Wachstum', unit: '%', higher: true },
  { id: 'revenueGrowthQ', label: 'Umsatz letztes Quartal ggü. Vorjahr', group: 'Wachstum', unit: '%', higher: true, peer: false },
  { id: 'epsGrowth', label: 'Gewinn je Aktie (12 Monate)', group: 'Wachstum', unit: '%', higher: true },
  { id: 'grossMargin', label: 'Bruttomarge', group: 'Profitabilität', unit: '%', higher: true },
  { id: 'operatingMargin', label: 'Operative Marge', group: 'Profitabilität', unit: '%', higher: true },
  { id: 'netMargin', label: 'Nettomarge', group: 'Profitabilität', unit: '%', higher: true },
  { id: 'fcfMargin', label: 'Free-Cashflow-Marge', group: 'Profitabilität', unit: '%', higher: true },
  { id: 'roe', label: 'Eigenkapitalrendite', group: 'Profitabilität', unit: '%', higher: true },
  { id: 'pe', label: 'KGV (12 Monate)', group: 'Bewertung', unit: 'x', higher: false },
  { id: 'forwardPe', label: 'KGV (erwartet)', group: 'Bewertung', unit: 'x', higher: false },
  { id: 'ps', label: 'Kurs-Umsatz-Verhältnis', group: 'Bewertung', unit: 'x', higher: false },
  { id: 'dividendYield', label: 'Dividendenrendite', group: 'Bewertung', unit: '%', higher: true },
  { id: 'debtToEquity', label: 'Verschuldung (Fremd- zu Eigenkapital)', group: 'Bilanz', unit: 'x', higher: false },
];

const SECTORS = {
  'Electronic Technology': 'Elektronische Technologie', 'Technology Services': 'Technologie-Dienstleistungen', Finance: 'Finanzen',
  'Health Technology': 'Gesundheitstechnologie', 'Health Services': 'Gesundheitsdienste', 'Retail Trade': 'Einzelhandel',
  'Consumer Durables': 'Langlebige Konsumgüter', 'Consumer Non-Durables': 'Verbrauchsgüter', 'Consumer Services': 'Konsumdienstleistungen',
  'Producer Manufacturing': 'Industrieproduktion', 'Energy Minerals': 'Energie', Utilities: 'Versorger', Communications: 'Kommunikation',
  Transportation: 'Transport', 'Process Industries': 'Grundstoffverarbeitung', 'Non-Energy Minerals': 'Rohstoffe',
  'Commercial Services': 'Unternehmensdienstleistungen', 'Distribution Services': 'Großhandel', 'Industrial Services': 'Industriedienstleistungen',
  Miscellaneous: 'Sonstiges', Technology: 'Technologie', Healthcare: 'Gesundheit', 'Financial Services': 'Finanzen',
  'Consumer Cyclical': 'Zyklischer Konsum', 'Consumer Defensive': 'Basiskonsum', Industrials: 'Industrie', Energy: 'Energie',
  'Real Estate': 'Immobilien', 'Basic Materials': 'Grundstoffe', 'Communication Services': 'Kommunikation',
};
const sectorName = (s) => SECTORS[s] || s || '';

/** History arrays: TradingView sends newest first; checked against the last value when possible. */
function series(h, last) {
  if (!Array.isArray(h)) return [];
  const arr = h.map(num);
  if (Number.isFinite(last) && arr.length > 1 && arr[arr.length - 1] === last && arr[0] !== last) arr.reverse();
  return arr;
}

function quarterLabel(endMs, i) {
  if (!endMs) return i === 0 ? 'letztes Quartal' : `vor ${i} Quartal${i > 1 ? 'en' : ''}`;
  const d = new Date(endMs);
  d.setUTCMonth(d.getUTCMonth() - 3 * i);
  return `${d.toLocaleDateString('de-DE', { month: 'short', timeZone: 'UTC' }).replace('.', '')} ${String(d.getUTCFullYear()).slice(2)}`;
}

/** TradingView row -> figures. */
function fromTradingView(v) {
  if (!v) return null;
  const m = {
    grossMargin: first(v.gross_margin, v.gross_margin_ttm),
    operatingMargin: first(v.operating_margin, v.operating_margin_ttm),
    netMargin: first(v.after_tax_margin, v.net_margin_ttm, v.net_margin),
    fcfMargin: num(v.free_cash_flow_margin_ttm),
    roe: num(v.return_on_equity),
    debtToEquity: num(v.debt_to_equity),
    revenueGrowth: num(v.total_revenue_yoy_growth_ttm),
    revenueGrowthQ: num(v.total_revenue_yoy_growth_fq),
    epsGrowth: num(v.earnings_per_share_diluted_yoy_growth_ttm),
    epsGrowthQ: num(v.earnings_per_share_diluted_yoy_growth_fq),
    pe: num(v.price_earnings_ttm),
    forwardPe: num(v.price_earnings_forward_fy),
    ps: first(v.price_revenue_ttm, v.price_sales_ratio),
    dividendYield: num(v.dividend_yield_recent),
    marketCap: num(v.market_cap_basic),
    target: num(v.price_target_average),
  };
  const total = num(v.recommendation_total);
  const analysts = total ? { buy: num(v.recommendation_buy) || 0, hold: num(v.recommendation_hold) || 0, sell: num(v.recommendation_sell) || 0, total } : null;
  const rev = series(v.total_revenue_fq_h, num(v.total_revenue_fq));
  const gp = series(v.gross_profit_fq_h);
  const ni = series(v.net_income_fq_h);
  const eps = series(v.earnings_per_share_diluted_fq_h);
  const end = tsMs(v.fiscal_period_end_fq) || tsMs(v.most_recent_quarter_date);
  const quarters = [];
  for (let i = 0; i < Math.min(8, rev.length || eps.length); i++) {
    quarters.push({
      label: quarterLabel(end, i),
      revenue: rev[i], eps: eps[i],
      grossMargin: pctOf(gp[i], rev[i]), netMargin: pctOf(ni[i], rev[i]),
      revenueYoY: growth(rev[i], rev[i + 4]), epsYoY: Number.isFinite(eps[i + 4]) && eps[i + 4] > 0 ? growth(eps[i], eps[i + 4]) : undefined,
    });
  }
  return {
    source: 'TradingView',
    currency: typeof v.fundamental_currency_code === 'string' ? v.fundamental_currency_code : undefined,
    sector: v.sector || '', industry: v.industry || '',
    m, analysts, quarters,
    next: { epsEst: num(v.earnings_per_share_forecast_next_fq), revenueEst: num(v.revenue_forecast_next_fq) },
  };
}

/** Yahoo quoteSummary (financialData, summaryDetail, defaultKeyStatistics, earnings, earningsHistory, earningsTrend, assetProfile). */
function fromYahoo(res) {
  if (!res) return null;
  const raw = (x) => (x && typeof x === 'object' ? num(x.raw) : num(x));
  const pc = (x) => { const r = raw(x); return r === undefined ? undefined : r * 100; };
  const fd = res.financialData || {}, sd = res.summaryDetail || {}, ks = res.defaultKeyStatistics || {}, ap = res.assetProfile || {};
  const m = {
    grossMargin: pc(fd.grossMargins), operatingMargin: pc(fd.operatingMargins), netMargin: pc(fd.profitMargins),
    roe: pc(fd.returnOnEquity), debtToEquity: raw(fd.debtToEquity) !== undefined ? raw(fd.debtToEquity) / 100 : undefined,
    revenueGrowthQ: pc(fd.revenueGrowth), epsGrowthQ: pc(fd.earningsGrowth),
    pe: raw(sd.trailingPE), forwardPe: raw(sd.forwardPE) ?? raw(ks.forwardPE), ps: raw(sd.priceToSalesTrailing12Months),
    dividendYield: pc(sd.dividendYield), marketCap: raw(sd.marketCap), target: raw(fd.targetMeanPrice),
  };
  const fcf = raw(fd.freeCashflow), rev = raw(fd.totalRevenue);
  if (Number.isFinite(fcf) && rev) m.fcfMargin = (fcf / rev) * 100;
  // earnings per share vs. estimate, newest first
  const hist = (res.earningsHistory?.history || []).map((x) => ({
    end: tsMs(raw(x.quarter)), eps: raw(x.epsActual), epsEst: raw(x.epsEstimate), surprisePct: pc(x.surprisePercent),
  })).filter((x) => Number.isFinite(x.eps)).sort((a, b) => (b.end || 0) - (a.end || 0));
  const trend = Object.fromEntries((res.earningsTrend?.trend || []).map((t) => [t.period, t]));
  const t0 = trend['0q'], t0y = trend['0y'], t1y = trend['+1y'];
  return {
    source: 'Yahoo',
    currency: fd.financialCurrency || res.earnings?.financialCurrency || undefined,
    sector: ap.sector || '', industry: ap.industry || '',
    m, epsHistory: hist,
    next: {
      epsEst: raw(t0?.earningsEstimate?.avg), revenueEst: raw(t0?.revenueEstimate?.avg),
      revenueGrowthEst: pc(t0?.revenueEstimate?.growth), epsGrowthEst: pc(t0?.earningsEstimate?.growth),
      yearRevenueGrowthEst: pc(t0y?.revenueEstimate?.growth), nextYearRevenueGrowthEst: pc(t1y?.revenueEstimate?.growth),
      analysts: raw(t0?.earningsEstimate?.numberOfAnalysts),
    },
    recommendation: typeof fd.recommendationKey === 'string' ? fd.recommendationKey : undefined,
    analystCount: raw(fd.numberOfAnalystOpinions),
  };
}

/**
 * Several partial records -> one. Earlier sources win field by field (the user's API providers
 * come first, then TradingView, then Yahoo); `from` says where each figure came from.
 */
function mergeSources(parts) {
  const list = (parts || []).filter(Boolean);
  if (!list.length) return null;
  const m = {}, from = {}, next = {};
  for (const p of list) {
    for (const [k, v] of Object.entries(p.m || {})) if (Number.isFinite(v) && m[k] === undefined) { m[k] = v; from[k] = p.source; }
    for (const [k, v] of Object.entries(p.next || {})) if (v !== undefined && v !== null && next[k] === undefined) next[k] = v;
  }
  const withRevenue = list.find((p) => (p.quarters || []).filter((q) => Number.isFinite(q.revenue)).length >= 4) || list.find((p) => (p.quarters || []).length);
  const eps = list.find((p) => (p.epsHistory || []).length >= 2) || list.find((p) => (p.epsHistory || []).length);
  const tv = list.find((p) => p.source === 'TradingView');
  const firstOf = (k) => list.map((p) => p[k]).find((v) => v);
  const used = new Set([...Object.values(from), withRevenue?.source, eps?.source, tv && (tv.industry ? tv.source : null)].filter(Boolean));
  const sector = firstOf('sector') || '';
  return {
    sources: list.map((p) => p.source).filter((x) => used.has(x)),
    from, currency: firstOf('currency'),
    sector, sectorDe: sectorName(sector), industry: firstOf('industry') || '',
    tvIndustry: tv?.industry || '', tvSector: tv?.sector || '',
    m, analysts: firstOf('analysts') || null, recommendation: firstOf('recommendation'), analystCount: firstOf('analystCount'),
    quarters: withRevenue?.quarters || [], quartersFrom: withRevenue?.source || '',
    epsHistory: eps?.epsHistory || [], next,
  };
}

/** Kept for the tests and older callers. */
function combine(tv, yh) { return mergeSources([tv, yh]); }

/** Enough to skip further (paid) providers: the core figures and the per-share history. */
function isComplete(d) {
  if (!d) return false;
  const core = ['grossMargin', 'operatingMargin', 'netMargin', 'roe', 'pe'].filter((k) => Number.isFinite(d.m?.[k])).length;
  const growth = Number.isFinite(d.m?.revenueGrowth) || Number.isFinite(d.m?.revenueGrowthQ);
  return core >= 4 && growth && (d.epsHistory || []).length >= 2;
}

/** A provider answer with anything usable in it. */
function hasFigures(p) {
  return Boolean(p && (Object.values(p.m || {}).some(Number.isFinite) || (p.quarters || []).length || (p.epsHistory || []).length));
}

function median(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (v.length < 3) return undefined;
  const k = Math.floor(v.length / 2);
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
}

/** Industry median from screener rows (column -> value), outliers trimmed for ratios. */
function peerMedian(rows) {
  const list = (rows || []).map((r) => fromTradingView(r)?.m).filter(Boolean);
  const out = {};
  for (const { id, unit } of METRICS) {
    if (id === 'revenueGrowthQ') continue;
    let vals = list.map((m) => m[id]);
    if (unit === 'x') vals = vals.filter((x) => x > 0 && x < 400); // negative P/E and extremes say nothing
    if (id === 'dividendYield') vals = vals.map((x) => x ?? 0);
    out[id] = median(vals);
  }
  return { n: list.length, median: out };
}

/** Rows for the card: value, industry median, difference. */
function compare(fund, peers) {
  if (!fund) return [];
  return METRICS.map((d) => {
    const v = fund.m?.[d.id];
    const p = d.peer === false ? undefined : peers?.median?.[d.id];
    let rel = 0;
    if (Number.isFinite(v) && Number.isFinite(p)) {
      const diff = d.unit === '%' ? v - p : (p ? (v / p - 1) * 100 : 0);
      const big = d.unit === '%' ? Math.abs(diff) >= 5 : Math.abs(diff) >= 25;
      const small = d.unit === '%' ? Math.abs(diff) < 1.5 : Math.abs(diff) < 8;
      rel = small ? 0 : (diff > 0 ? 1 : -1) * (big ? 2 : 1);
    }
    return { ...d, value: v, peer: p, rel, stronger: rel === 0 ? 0 : (rel > 0) === d.higher ? 1 : -1 };
  }).filter((r) => Number.isFinite(r.value));
}

/** Short wording of a comparison row, without judging. */
function relText(r) {
  if (!Number.isFinite(r.peer)) return '';
  if (r.rel === 0) return 'etwa gleich';
  const strong = Math.abs(r.rel) === 2 ? 'deutlich ' : '';
  if (r.group === 'Bewertung' && r.unit === 'x') return r.rel > 0 ? `${strong}teurer` : `${strong}günstiger`;
  if (r.id === 'debtToEquity') return r.rel > 0 ? `${strong}höher` : `${strong}niedriger`;
  return r.rel > 0 ? `${strong}darüber` : `${strong}darunter`;
}

const fmtPct = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d })} %`;
const fmtNum = (x, d = 1) => x.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
function fmtBig(x, cur = '') {
  if (!Number.isFinite(x)) return '–';
  const a = Math.abs(x);
  const [v, u] = a >= 1e12 ? [x / 1e12, 'Bio.'] : a >= 1e9 ? [x / 1e9, 'Mrd.'] : a >= 1e6 ? [x / 1e6, 'Mio.'] : [x, ''];
  return `${fmtNum(v, a >= 1e6 ? 1 : 0)}${u ? ' ' + u : ''}${cur ? ' ' + cur : ''}`;
}
const fmtVal = (r) => (r.unit === '%' ? `${fmtNum(r.value, 1)} %` : `${fmtNum(r.value, 1)}`);

/** "Ausgangslage" block for the thesis: the figures as they are today, with the industry next to them. */
function thesisBlock(fund, peers, { day, name } = {}) {
  const rows = compare(fund, peers);
  if (!rows.length) return '';
  const pick = ['revenueGrowth', 'grossMargin', 'operatingMargin', 'netMargin', 'roe', 'pe', 'forwardPe', 'debtToEquity'];
  const lines = rows.filter((r) => pick.includes(r.id)).map((r) => `– ${r.label}: ${fmtVal(r)}${Number.isFinite(r.peer) ? ` (Branche ${r.unit === '%' ? fmtNum(r.peer, 1) + ' %' : fmtNum(r.peer, 1)})` : ''}`);
  const q = fund.quarters?.[0];
  if (q && Number.isFinite(q.revenue)) lines.push(`– Letztes Quartal: Umsatz ${fmtBig(q.revenue, fund.currency)}${Number.isFinite(q.revenueYoY) ? ` (${fmtPct(q.revenueYoY)} ggü. Vorjahr)` : ''}`);
  return `Ausgangslage${name ? ' ' + name : ''} (Stand ${day || ''}${fund.industry ? `, Branche: ${fund.industry}` : ''}):\n${lines.join('\n')}`;
}

/** Figures worth watching as thesis KPIs, phrased with today's level. */
function kpiSuggestions(fund) {
  const m = fund?.m || {};
  const out = [];
  if (Number.isFinite(m.revenueGrowth)) out.push(`Umsatzwachstum (heute ${fmtPct(m.revenueGrowth, 0)})`);
  if (Number.isFinite(m.grossMargin)) out.push(`Bruttomarge (heute ${fmtNum(m.grossMargin, 0)} %)`);
  if (Number.isFinite(m.operatingMargin)) out.push(`Operative Marge (heute ${fmtNum(m.operatingMargin, 0)} %)`);
  if (Number.isFinite(m.fcfMargin)) out.push(`Free-Cashflow-Marge (heute ${fmtNum(m.fcfMargin, 0)} %)`);
  if (Number.isFinite(m.debtToEquity) && m.debtToEquity > 1) out.push(`Verschuldung (heute ${fmtNum(m.debtToEquity, 1)})`);
  return out.slice(0, 4);
}

/**
 * Digest of the last results: actual vs. estimate, growth, margins, what analysts expect next,
 * the price reaction and the record of the last quarters. Only figures that are there.
 */
function earningsDigest({ fund, earnings, reaction, name } = {}) {
  const e = earnings || {};
  const cur = e.currency || fund?.currency || '';
  // the quarter history may lag behind the release: only use it when it is the same quarter
  const hist0 = fund?.quarters?.[0];
  const same = !Number.isFinite(e.revActual) || !Number.isFinite(hist0?.revenue) || Math.abs(hist0.revenue / e.revActual - 1) < 0.03;
  const q = same ? fund?.quarters || [] : [];
  const q0 = q[0] || {}, q1 = q[1] || {}, q4 = q[4] || {};
  const m = same ? fund?.m || {} : {};
  const facts = [];
  const points = [];
  const revenue = Number.isFinite(e.revActual) ? e.revActual : q0.revenue;
  const eps = Number.isFinite(e.epsActual) ? e.epsActual : q0.eps;
  if (Number.isFinite(revenue)) {
    facts.push({ label: 'Umsatz', actual: revenue, est: e.revEstLast, surprisePct: e.revSurprisePct, yoy: q0.revenueYoY ?? m.revenueGrowthQ, big: true });
    points.push(`Umsatz ${fmtBig(revenue, cur)}${Number.isFinite(e.revSurprisePct) ? `: ${fmtNum(Math.abs(e.revSurprisePct), 1)} % ${e.revSurprisePct >= 0 ? 'über' : 'unter'} der Erwartung` : ''}${Number.isFinite(q0.revenueYoY ?? m.revenueGrowthQ) ? `, ${fmtPct(q0.revenueYoY ?? m.revenueGrowthQ)} zum Vorjahresquartal` : ''}.`);
  }
  if (Number.isFinite(eps)) {
    facts.push({ label: 'Gewinn je Aktie', actual: eps, est: e.epsEstLast, surprisePct: e.epsSurprisePct, yoy: q0.epsYoY ?? m.epsGrowthQ });
    points.push(`Gewinn je Aktie ${fmtNum(eps, 2)} ${cur}${Number.isFinite(e.epsSurprisePct) ? `: ${fmtNum(Math.abs(e.epsSurprisePct), 1)} % ${e.epsSurprisePct >= 0 ? 'über' : 'unter'} der Erwartung${Number.isFinite(e.epsEstLast) ? ` (${fmtNum(e.epsEstLast, 2)})` : ''}` : ''}${Number.isFinite(q0.epsYoY ?? m.epsGrowthQ) ? `, ${fmtPct(q0.epsYoY ?? m.epsGrowthQ)} zum Vorjahresquartal` : ''}.`);
  }
  const margins = {};
  if (Number.isFinite(q0.grossMargin)) {
    margins.gross = { now: q0.grossMargin, prevQ: q1.grossMargin, yearAgo: q4.grossMargin };
    points.push(`Bruttomarge im Quartal ${fmtNum(q0.grossMargin, 1)} %${Number.isFinite(q1.grossMargin) ? ` (Vorquartal ${fmtNum(q1.grossMargin, 1)} %` : ''}${Number.isFinite(q4.grossMargin) ? `${Number.isFinite(q1.grossMargin) ? ', ' : ' ('}Vorjahr ${fmtNum(q4.grossMargin, 1)} %` : ''}${Number.isFinite(q1.grossMargin) || Number.isFinite(q4.grossMargin) ? ')' : ''}.`);
  }
  if (Number.isFinite(q0.netMargin)) {
    margins.net = { now: q0.netMargin, prevQ: q1.netMargin, yearAgo: q4.netMargin };
    points.push(`Nettomarge ${fmtNum(q0.netMargin, 1)} %${Number.isFinite(q4.netMargin) ? ` (Vorjahr ${fmtNum(q4.netMargin, 1)} %)` : ''}.`);
  }
  const nx = fund?.next || {};
  const revNext = Number.isFinite(e.revEst) ? e.revEst : nx.revenueEst;
  const epsNext = Number.isFinite(e.epsEst) ? e.epsEst : nx.epsEst;
  const outlook = { revenueEst: revNext, epsEst: epsNext, revVsLast: growth(revNext, revenue), revGrowthEst: nx.revenueGrowthEst, yearRevenueGrowthEst: nx.yearRevenueGrowthEst };
  if (Number.isFinite(revNext) || Number.isFinite(epsNext)) {
    points.push(`Erwartung der Analysten fürs nächste Quartal: ${[Number.isFinite(revNext) && `Umsatz ${fmtBig(revNext, cur)}${Number.isFinite(outlook.revVsLast) ? ` (${fmtPct(outlook.revVsLast)} zum gerade gemeldeten Quartal)` : ''}`, Number.isFinite(epsNext) && `Gewinn je Aktie ${fmtNum(epsNext, 2)} ${cur}`].filter(Boolean).join(', ')}.`);
  }
  if (reaction && Number.isFinite(reaction.pct)) points.push(`Kursreaktion: ${fmtPct(reaction.pct)} vom Schlusskurs vor den Zahlen bis zum ersten Schlusskurs danach.`);
  const hist = (fund?.epsHistory || []).filter((x) => Number.isFinite(x.surprisePct) || (Number.isFinite(x.eps) && Number.isFinite(x.epsEst)));
  let record = null;
  if (hist.length >= 2) {
    const beats = hist.filter((x) => (x.surprisePct ?? (x.eps - x.epsEst)) >= 0).length;
    record = { beats, of: hist.length };
    const times = ['in keinem', 'einmal', 'zweimal', 'dreimal', 'viermal'][beats] || `${beats}-mal`;
    points.push(beats === hist.length
      ? `In den letzten ${hist.length} Quartalen lag der Gewinn je Aktie jedes Mal über oder auf der Erwartung.`
      : `In den letzten ${hist.length} Quartalen lag der Gewinn je Aktie ${times}${beats ? '' : ' Quartal'} über oder auf der Erwartung.`);
  }
  return { name, day: e.last || null, currency: cur, facts, margins, outlook, reaction: reaction || null, record, history: hist.slice(0, 4), points };
}

/** Text for the journal: the digest plus the questions of the review template. */
function digestText(d, { thesis } = {}) {
  const kpis = thesis?.kpis?.length ? thesis.kpis.map((k) => `– ${k}: …`).join('\n') : '– …';
  const kill = thesis?.kill?.length ? thesis.kill.map((k) => `– ${k}: unberührt / wackelt / eingetreten`).join('\n') : '– …';
  return `Quartalszahlen ${d.name || ''}${d.day ? ` vom ${new Date(d.day).toLocaleDateString('de-DE')}` : ''}\n${d.points.map((p) => '• ' + p).join('\n')}\n\nWas war wirklich wichtig?\n– \n\nKennzahlen meiner These:\n${kpis}\n\nKill-Kriterien:\n${kill}\n\nFazit: These bestätigt / geschwächt / gebrochen`;
}

module.exports = { TV_FUND, TV_PEER, METRICS, fromTradingView, fromYahoo, combine, mergeSources, isComplete, hasFigures, peerMedian, compare, relText, thesisBlock, kpiSuggestions, earningsDigest, digestText, sectorName, median, fmtBig };
