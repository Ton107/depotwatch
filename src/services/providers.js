'use strict';
/**
 * Optional data providers with the user's own API key: company figures, quarters and
 * earnings per share vs. estimate. Each adapter turns the provider's answer into the same
 * partial record as core/fundamentals.js uses; fields it cannot fill stay empty and are
 * taken from the next source (other providers, then TradingView and Yahoo).
 *
 * Adapters never see the key: they get `call(url, {cost, keyParam|keyHeader})`, which adds
 * the key, counts the calls against the limits and throws ProviderError on limits.
 */

class ProviderError extends Error {
  /** @param {'limit'|'auth'|'unsupported'|'other'} kind */
  constructor(message, kind = 'other', { until } = {}) { super(message); this.kind = kind; this.until = until; }
}

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() && !/^(none|null|nan|-|n\/a)$/i.test(v.trim())) { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
  return undefined;
};
const pick = (o, ...keys) => { for (const k of keys) { const v = num(o?.[k]); if (v !== undefined) return v; } return undefined; };
const pct = (x) => (x === undefined ? undefined : x * 100);
const time = (v) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? t : undefined; };
const enc = encodeURIComponent;
const split = (sym) => { const m = String(sym || '').match(/^(.+?)\.([A-Z]{1,3})$/); return m ? { code: m[1], sfx: m[2] } : { code: String(sym || ''), sfx: '' }; };
const surprise = (a, e) => (Number.isFinite(a) && Number.isFinite(e) && e !== 0 ? ((a - e) / Math.abs(e)) * 100 : undefined);

/** Quarter rows (newest first) -> quarters with margins and growth; TTM growth when 8 quarters are there. */
function quarters(rows) {
  const q = rows.filter((r) => Number.isFinite(r.revenue) || Number.isFinite(r.eps)).slice(0, 12);
  const out = q.map((r, i) => {
    const y = q[i + 4];
    const d = r.end ? new Date(r.end) : null;
    return {
      label: d ? `${d.toLocaleDateString('de-DE', { month: 'short', timeZone: 'UTC' }).replace('.', '')} ${String(d.getUTCFullYear()).slice(2)}` : `vor ${i} Q.`,
      end: r.end, revenue: r.revenue, eps: r.eps,
      grossMargin: Number.isFinite(r.grossProfit) && r.revenue ? (r.grossProfit / r.revenue) * 100 : r.grossMargin,
      netMargin: Number.isFinite(r.netIncome) && r.revenue ? (r.netIncome / r.revenue) * 100 : r.netMargin,
      revenueYoY: Number.isFinite(y?.revenue) && y.revenue > 0 && Number.isFinite(r.revenue) ? (r.revenue / y.revenue - 1) * 100 : undefined,
      epsYoY: Number.isFinite(y?.eps) && y.eps > 0 && Number.isFinite(r.eps) ? (r.eps / y.eps - 1) * 100 : undefined,
    };
  });
  const sum = (a, b) => q.slice(a, b).reduce((s, r) => s + (r.revenue || 0), 0);
  const ttm = q.length >= 8 && q.slice(0, 8).every((r) => Number.isFinite(r.revenue)) && sum(4, 8) > 0 ? (sum(0, 4) / sum(4, 8) - 1) * 100 : undefined;
  const gp = q.slice(0, 4).every((r) => Number.isFinite(r.grossProfit) && Number.isFinite(r.revenue)) && q.length >= 4 && sum(0, 4) > 0
    ? (q.slice(0, 4).reduce((s, r) => s + r.grossProfit, 0) / sum(0, 4)) * 100 : undefined;
  return { list: out.slice(0, 8), revenueGrowthTtm: ttm, grossMarginTtm: gp, revenueGrowthQ: out[0]?.revenueYoY };
}

// Yahoo suffix -> EODHD exchange code
const EODHD_EX = { DE: 'XETRA', F: 'F', L: 'LSE', PA: 'PA', AS: 'AS', MI: 'MI', MC: 'MC', SW: 'SW', CO: 'CO', OL: 'OL', HE: 'HE', ST: 'ST', TO: 'TO', HK: 'HK', VI: 'VI', BR: 'BR', LS: 'LS', IR: 'IR' };
// Yahoo suffix -> Alpha Vantage suffix
const AV_EX = { DE: 'DEX', L: 'LON', TO: 'TRT' };

const PROVIDERS = {
  finnhub: {
    id: 'finnhub',
    name: 'Finnhub',
    signup: 'https://finnhub.io/register',
    pricing: 'https://finnhub.io/pricing',
    info: 'Kostenlos: 60 Abrufe pro Minute, vor allem US-Aktien. Liefert Margen, Wachstum, Bewertung, Margen je Quartal und Gewinn je Aktie gegen die Erwartung.',
    defaults: { perDay: 0, perMinute: 60, usOnly: true },
    perStock: 3,
    symbol(y, cfg = {}) {
      const { code, sfx } = split(y);
      if (sfx) return cfg.usOnly === false ? y : null;
      return code.replace('-', '.');
    },
    async fundamentals(sym, call) {
      const get = (p) => call(`https://finnhub.io/api/v1${p}`, { cost: 1, keyHeader: 'X-Finnhub-Token' });
      const met = await get(`/stock/metric?symbol=${enc(sym)}&metric=all`);
      const m0 = met?.metric || {};
      if (!Object.keys(m0).length) throw new ProviderError('keine Kennzahlen zu diesem Wert', 'unsupported');
      const [earn, prof] = await Promise.all([get(`/stock/earnings?symbol=${enc(sym)}`).catch(() => null), get(`/stock/profile2?symbol=${enc(sym)}`).catch(() => null)]);
      const m = {
        grossMargin: pick(m0, 'grossMarginTTM'), operatingMargin: pick(m0, 'operatingMarginTTM'), netMargin: pick(m0, 'netProfitMarginTTM'),
        roe: pick(m0, 'roeTTM'), pe: pick(m0, 'peTTM', 'peExclExtraTTM', 'peBasicExclExtraTTM'), forwardPe: pick(m0, 'forwardPE'),
        ps: pick(m0, 'psTTM'), revenueGrowth: pick(m0, 'revenueGrowthTTMYoy'), revenueGrowthQ: pick(m0, 'revenueGrowthQuarterlyYoy'),
        epsGrowth: pick(m0, 'epsGrowthTTMYoy'), epsGrowthQ: pick(m0, 'epsGrowthQuarterlyYoy'),
        debtToEquity: pick(m0, 'totalDebt/totalEquityQuarterly', 'totalDebt/totalEquityAnnual'),
        dividendYield: pick(m0, 'currentDividendYieldTTM', 'dividendYieldIndicatedAnnual'),
        marketCap: pick(m0, 'marketCapitalization') !== undefined ? pick(m0, 'marketCapitalization') * 1e6 : undefined,
      };
      // quarterly series: [{period, v}], margins sometimes as fractions
      const sq = met?.series?.quarterly || {};
      const scale = (arr) => { const vs = (arr || []).map((x) => num(x?.v)).filter((v) => v !== undefined); return vs.length && Math.max(...vs.map(Math.abs)) <= 1.5 ? 100 : 1; };
      const byPeriod = new Map();
      for (const [k, f] of [['grossMargin', scale(sq.grossMargin)], ['netMargin', scale(sq.netMargin)], ['eps', 1]]) {
        for (const x of sq[k] || []) { const t = time(x?.period); const v = num(x?.v); if (t && v !== undefined) byPeriod.set(t, { ...(byPeriod.get(t) || { end: t }), [k]: v * f }); }
      }
      const rows = [...byPeriod.values()].sort((a, b) => b.end - a.end);
      const qs = quarters(rows);
      const epsHistory = (Array.isArray(earn) ? earn : []).map((x) => ({ end: time(x.period), eps: num(x.actual), epsEst: num(x.estimate), surprisePct: num(x.surprisePercent) ?? surprise(num(x.actual), num(x.estimate)) }))
        .filter((x) => Number.isFinite(x.eps)).sort((a, b) => (b.end || 0) - (a.end || 0)).slice(0, 8);
      return {
        source: 'Finnhub', currency: prof?.currency || undefined, industry: prof?.finnhubIndustry || '', website: prof?.weburl || '',
        m, quarters: qs.list.filter((q) => Number.isFinite(q.grossMargin) || Number.isFinite(q.eps)), epsHistory, next: {},
      };
    },
  },

  fmp: {
    id: 'fmp',
    name: 'Financial Modeling Prep',
    signup: 'https://site.financialmodelingprep.com/register',
    pricing: 'https://site.financialmodelingprep.com/pricing-plans',
    info: 'Kostenlos: 250 Abrufe pro Tag, im Gratistarif vor allem US-Werte. Liefert Kennzahlen, Quartalszahlen der Gewinn- und Verlustrechnung, Gewinn und Umsatz gegen die Erwartung und den nächsten Termin.',
    defaults: { perDay: 250, perMinute: 0 },
    perStock: 5,
    symbol(y) { return String(y || ''); },
    async fundamentals(sym, call) {
      const get = (p) => call(`https://financialmodelingprep.com/stable/${p}`, { cost: 1, keyParam: 'apikey' });
      const first = (x) => (Array.isArray(x) ? x[0] : x) || null;
      const ratios = first(await get(`ratios-ttm?symbol=${enc(sym)}`));
      if (!ratios) throw new ProviderError('keine Kennzahlen zu diesem Wert', 'unsupported');
      const [km, inc, earn, prof] = await Promise.all([
        get(`key-metrics-ttm?symbol=${enc(sym)}`).then(first).catch(() => null),
        get(`income-statement?symbol=${enc(sym)}&period=quarter&limit=8`).catch(() => []),
        get(`earnings?symbol=${enc(sym)}&limit=12`).catch(() => []),
        get(`profile?symbol=${enc(sym)}`).then(first).catch(() => null),
      ]);
      const rows = (Array.isArray(inc) ? inc : []).map((x) => ({ end: time(x.date), revenue: num(x.revenue), grossProfit: num(x.grossProfit), netIncome: num(x.netIncome), eps: pick(x, 'epsDiluted', 'epsdiluted', 'eps') }))
        .sort((a, b) => (b.end || 0) - (a.end || 0));
      const qs = quarters(rows);
      const m = {
        grossMargin: pct(pick(ratios, 'grossProfitMarginTTM')) ?? qs.grossMarginTtm,
        operatingMargin: pct(pick(ratios, 'operatingProfitMarginTTM')),
        netMargin: pct(pick(ratios, 'netProfitMarginTTM')),
        pe: pick(ratios, 'priceToEarningsRatioTTM', 'peRatioTTM'),
        ps: pick(ratios, 'priceToSalesRatioTTM'),
        debtToEquity: pick(ratios, 'debtToEquityRatioTTM', 'debtEquityRatioTTM'),
        dividendYield: pick(ratios, 'dividendYieldPercentageTTM', 'dividendYielPercentageTTM') ?? pct(pick(ratios, 'dividendYieldTTM')),
        roe: pct(pick(km, 'returnOnEquityTTM', 'roeTTM')),
        marketCap: pick(km, 'marketCap', 'marketCapTTM') ?? pick(prof, 'marketCap', 'mktCap'),
        revenueGrowth: qs.revenueGrowthTtm, revenueGrowthQ: qs.revenueGrowthQ,
      };
      const now = Date.now();
      const list = (Array.isArray(earn) ? earn : []).map((x) => ({ end: time(x.date), eps: num(x.epsActual), epsEst: num(x.epsEstimated), rev: num(x.revenueActual), revEst: num(x.revenueEstimated) }));
      const past = list.filter((x) => Number.isFinite(x.eps)).sort((a, b) => (b.end || 0) - (a.end || 0));
      const upcoming = list.filter((x) => !Number.isFinite(x.eps) && x.end && x.end > now - 864e5).sort((a, b) => a.end - b.end)[0];
      return {
        source: 'Financial Modeling Prep', currency: prof?.currency || undefined, sector: prof?.sector || '', industry: prof?.industry || '', website: prof?.website || '',
        m, quarters: qs.list,
        epsHistory: past.slice(0, 8).map((x) => ({ end: x.end, eps: x.eps, epsEst: x.epsEst, surprisePct: surprise(x.eps, x.epsEst) })),
        next: upcoming ? { date: upcoming.end, epsEst: upcoming.epsEst, revenueEst: upcoming.revEst } : {},
      };
    },
  },

  eodhd: {
    id: 'eodhd',
    name: 'EODHD',
    signup: 'https://eodhd.com/register',
    pricing: 'https://eodhd.com/pricing',
    info: 'Weltweit, auch deutsche und europäische Aktien. Fundamentaldaten gibt es ab dem Fundamentals-Tarif; kostenlos nur 20 Abrufe pro Tag, und eine Abfrage kostet 10.',
    defaults: { perDay: 20, perMinute: 0 },
    perStock: 10,
    symbol(y) {
      const { code, sfx } = split(y);
      if (!sfx) return `${code}.US`;
      return EODHD_EX[sfx] ? `${code}.${EODHD_EX[sfx]}` : null;
    },
    async fundamentals(sym, call) {
      const filter = 'General,Highlights,Valuation,Earnings,Financials::Income_Statement::quarterly';
      const j = await call(`https://eodhd.com/api/fundamentals/${enc(sym)}?fmt=json&filter=${enc(filter)}`, { cost: 10, keyParam: 'api_token' });
      if (!j || typeof j !== 'object' || (!j.Highlights && !j.General)) throw new ProviderError('keine Kennzahlen zu diesem Wert', 'unsupported');
      const H = j.Highlights || {}, V = j.Valuation || {}, G = j.General || {};
      const incQ = j['Financials::Income_Statement::quarterly'] || j.Financials?.Income_Statement?.quarterly || {};
      const rows = Object.values(incQ).map((x) => ({ end: time(x.date), revenue: num(x.totalRevenue), grossProfit: num(x.grossProfit), netIncome: num(x.netIncome) }))
        .sort((a, b) => (b.end || 0) - (a.end || 0));
      const qs = quarters(rows);
      const hist = Object.values(j.Earnings?.History || {}).map((x) => ({ end: time(x.date), eps: num(x.epsActual), epsEst: num(x.epsEstimate), surprisePct: num(x.surprisePercent) }))
        .filter((x) => Number.isFinite(x.eps)).sort((a, b) => (b.end || 0) - (a.end || 0)).slice(0, 8);
      const trend = Object.values(j.Earnings?.Trend || {});
      const t0 = trend.find((t) => t.period === '0q');
      const t0y = trend.find((t) => t.period === '0y');
      return {
        source: 'EODHD', currency: G.CurrencyCode || undefined, sector: G.Sector || G.GicSector || '', industry: G.Industry || '', website: G.WebURL || '',
        m: {
          netMargin: pct(pick(H, 'ProfitMargin')), operatingMargin: pct(pick(H, 'OperatingMarginTTM')), roe: pct(pick(H, 'ReturnOnEquityTTM')),
          revenueGrowthQ: pct(pick(H, 'QuarterlyRevenueGrowthYOY')), epsGrowthQ: pct(pick(H, 'QuarterlyEarningsGrowthYOY')),
          pe: pick(H, 'PERatio') ?? pick(V, 'TrailingPE'), forwardPe: pick(V, 'ForwardPE'), ps: pick(V, 'PriceSalesTTM'),
          dividendYield: pct(pick(H, 'DividendYield')), marketCap: pick(H, 'MarketCapitalization'),
          grossMargin: qs.grossMarginTtm, revenueGrowth: qs.revenueGrowthTtm, target: pick(H, 'WallStreetTargetPrice'),
        },
        quarters: qs.list, epsHistory: hist,
        next: { epsEst: pick(t0, 'earningsEstimateAvg') ?? pick(H, 'EPSEstimateCurrentQuarter'), revenueEst: pick(t0, 'revenueEstimateAvg'), yearRevenueGrowthEst: pct(pick(t0y, 'revenueEstimateGrowth')) },
      };
    },
    /** The provider's own count: calls today and the daily limit. */
    async usage(call) {
      const j = await call('https://eodhd.com/api/user?fmt=json', { cost: 0, keyParam: 'api_token' });
      return { used: num(j?.apiRequests), limit: num(j?.dailyRateLimit) };
    },
  },

  alphavantage: {
    id: 'alphavantage',
    name: 'Alpha Vantage',
    signup: 'https://www.alphavantage.co/support/#api-key',
    pricing: 'https://www.alphavantage.co/premium/',
    info: 'Kostenlos: 25 Abrufe pro Tag und 5 pro Minute, also nur für wenige Werte am Tag. US-Aktien, dazu Xetra, London und Toronto.',
    defaults: { perDay: 25, perMinute: 5 },
    perStock: 2,
    symbol(y) {
      const { code, sfx } = split(y);
      if (!sfx) return code.replace('-', '.');
      return AV_EX[sfx] ? `${code}.${AV_EX[sfx]}` : null;
    },
    async fundamentals(sym, call) {
      const get = (fn) => call(`https://www.alphavantage.co/query?function=${fn}&symbol=${enc(sym)}`, { cost: 1, keyParam: 'apikey' });
      const o = await get('OVERVIEW');
      if (!o || !o.Symbol) throw new ProviderError('keine Kennzahlen zu diesem Wert', 'unsupported');
      const earn = await get('EARNINGS').catch(() => null);
      const rev = num(o.RevenueTTM), gp = num(o.GrossProfitTTM);
      return {
        source: 'Alpha Vantage', currency: o.Currency || undefined, sector: o.Sector || '', industry: o.Industry || '',
        m: {
          grossMargin: rev && Number.isFinite(gp) ? (gp / rev) * 100 : undefined,
          operatingMargin: pct(num(o.OperatingMarginTTM)), netMargin: pct(num(o.ProfitMargin)), roe: pct(num(o.ReturnOnEquityTTM)),
          revenueGrowthQ: pct(num(o.QuarterlyRevenueGrowthYOY)), epsGrowthQ: pct(num(o.QuarterlyEarningsGrowthYOY)),
          pe: pick(o, 'TrailingPE', 'PERatio'), forwardPe: num(o.ForwardPE), ps: num(o.PriceToSalesRatioTTM),
          dividendYield: pct(num(o.DividendYield)), marketCap: num(o.MarketCapitalization), target: num(o.AnalystTargetPrice),
        },
        quarters: [],
        epsHistory: (earn?.quarterlyEarnings || []).map((x) => ({ end: time(x.fiscalDateEnding), eps: num(x.reportedEPS), epsEst: num(x.estimatedEPS), surprisePct: num(x.surprisePercentage) }))
          .filter((x) => Number.isFinite(x.eps)).slice(0, 8),
        next: {},
      };
    },
  },
};

const ORDER = ['finnhub', 'fmp', 'eodhd', 'alphavantage'];

/**
 * Reads a provider's answer: JSON, or a ProviderError for limits, a refused key or a value
 * the plan does not cover. `status` is the HTTP status, `body` the parsed JSON or text.
 */
function classify(id, status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body || {}).slice(0, 400);
  const msg = (typeof body === 'object' && body && (body['Error Message'] || body.error || body.Information || body.Note || body.message)) || '';
  const all = `${msg} ${typeof body === 'string' ? body.slice(0, 300) : ''}`;
  if (status === 429 || /rate limit|limit reach|call frequency|too many requests|requests per (day|minute)|daily limit|exceeded/i.test(all)) {
    const minute = /per minute|call frequency|1 request per second|per second/i.test(all) && !/per day|daily/i.test(all);
    return new ProviderError(minute ? 'Limit pro Minute erreicht' : 'Tageslimit erreicht', 'limit', { until: minute ? 'minute' : 'day' });
  }
  if (status === 401 || /invalid api key|api key is invalid|apikey is invalid|wrong api|unauthori[sz]ed|invalid token|no valid api key/i.test(all)) return new ProviderError('Der Key wurde abgelehnt', 'auth');
  if (status === 402 || status === 403 || /premium|subscription|upgrade|not available under|exclusive|special endpoint|you don't have access|access denied|plan/i.test(all)) return new ProviderError('Im aktuellen Tarif nicht enthalten', 'unsupported');
  if (status === 404) return new ProviderError('Wert beim Anbieter nicht gefunden', 'unsupported');
  if (status >= 400) return new ProviderError(`HTTP ${status}`, 'other');
  if (msg && typeof msg === 'string' && !Array.isArray(body)) return new ProviderError(msg.slice(0, 160), 'other');
  void id; void text;
  return null;
}

module.exports = { PROVIDERS, ORDER, ProviderError, classify, quarters, num };
