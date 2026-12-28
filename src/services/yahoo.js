'use strict';
/**
 * Yahoo Finance (unofficial public endpoints). Used for quotes, charts, daily history,
 * symbol search by ISIN and, as a fallback, earnings dates.
 * These endpoints are not an official API and may change; every caller handles failure.
 */
const { request, getJson, HttpError } = require('./http');

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

async function getFromAnyHost(path, opts) {
  let err;
  for (const h of HOSTS) {
    try { return await getJson(h + path, opts); } catch (e) { err = e; }
  }
  throw err;
}

function parseChart(json) {
  const res = json?.chart?.result?.[0];
  if (!res?.meta) throw new HttpError(json?.chart?.error?.description || 'Keine Kursdaten', 404);
  const m = res.meta;
  const ts = res.timestamp || [];
  const closes = res.indicators?.quote?.[0]?.close || [];
  const adj = res.indicators?.adjclose?.[0]?.adjclose;
  const offset = Number(m.gmtoffset) || 0;
  const points = [];
  ts.forEach((t, i) => {
    const c = closes[i];
    if (c !== null && c !== undefined && Number.isFinite(c)) points.push([t * 1000, c, adj ? adj[i] : undefined]);
  });
  const price = Number(m.regularMarketPrice);
  const prev = Number(m.chartPreviousClose ?? m.previousClose);
  const splits = Object.values(res.events?.splits || {}).map((x) => [new Date((Number(x.date) + offset) * 1000).toISOString().slice(0, 10), Number(x.numerator) / Number(x.denominator)])
    .filter(([, f]) => Number.isFinite(f) && f > 0 && f !== 1).sort((a, b) => a[0].localeCompare(b[0]));
  return {
    symbol: m.symbol,
    // keep the case: Yahoo uses "GBp" / "ZAc" / "ILA" for prices in minor units
    currency: String(m.currency || 'EUR'),
    exchange: m.exchangeName || '',
    name: m.longName || m.shortName || '',
    type: m.instrumentType || '',
    price: Number.isFinite(price) ? price : points.at(-1)?.[1],
    prevClose: Number.isFinite(prev) && prev > 0 ? prev : points[0]?.[1],
    time: (Number(m.regularMarketTime) || 0) * 1000,
    gmtoffset: offset,
    points,
    splits,
  };
}

/** Intraday quote and chart: range 1d/5d with 5m/30m candles. */
async function chart(symbol, range = '1d', interval = '5m') {
  const p = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  return parseChart(await getFromAnyHost(p, { timeout: 12000 }));
}

/** Daily closes since a day ("YYYY-MM-DD"), as [[day, close]] in the exchange's local calendar. */
async function daily(symbol, fromDay) {
  const p1 = Math.floor(Date.parse(fromDay + 'T00:00:00Z') / 1000) - 7 * 86400;
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  const p = `/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplit`;
  const c = parseChart(await getFromAnyHost(p, { timeout: 20000 }));
  const byDay = new Map();
  for (const [ms, close] of c.points) byDay.set(new Date(ms + c.gmtoffset * 1000).toISOString().slice(0, 10), close);
  return { currency: c.currency, series: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])), splits: c.splits };
}

/**
 * Open, high, low, close and volume, adjusted for splits.
 * @param {{from?:string, range?:string, interval?:string}} o  daily bars since a day, or a range with an interval
 */
async function bars(symbol, { from, range, interval = '1d' } = {}) {
  const span = from ? `period1=${Math.floor(Date.parse(from + 'T00:00:00Z') / 1000)}&period2=${Math.floor(Date.now() / 1000) + 86400}` : `range=${range}`;
  const j = await getFromAnyHost(`/v8/finance/chart/${encodeURIComponent(symbol)}?${span}&interval=${interval}&includePrePost=false&events=split`, { timeout: 20000 });
  const res = j?.chart?.result?.[0];
  if (!res?.meta) throw new HttpError(j?.chart?.error?.description || 'Keine Kursdaten', 404);
  const q = res.indicators?.quote?.[0] || {};
  const offset = (Number(res.meta.gmtoffset) || 0) * 1000, daily = interval === '1d';
  const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const out = [];
  (res.timestamp || []).forEach((t, i) => {
    const c = q.close?.[i];
    if (!ok(c)) return;
    const o = ok(q.open?.[i]) ? q.open[i] : c;
    // daily bars carry their calendar day, short ones the real time
    const at = daily ? Date.parse(new Date(t * 1000 + offset).toISOString().slice(0, 10) + 'T00:00:00Z') : t * 1000;
    out.push({ t: at, o, h: ok(q.high?.[i]) ? q.high[i] : Math.max(o, c), l: ok(q.low?.[i]) ? q.low[i] : Math.min(o, c), c, v: Number(q.volume?.[i]) || 0 });
  });
  return { currency: String(res.meta.currency || 'EUR'), bars: out };
}

/** Annual and quarterly accounts (four years, five quarters) from the fundamentals time series. */
async function accounts(symbol) {
  const { YAHOO_TYPES } = require('../core/company');
  const p2 = Math.floor(Date.now() / 1000);
  const get = async (period) => {
    const types = YAHOO_TYPES.map((t) => period + t).join(',');
    const path = `/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${types}&period1=946684800&period2=${p2}`;
    let err;
    for (const h of [...HOSTS].reverse()) {
      try {
        const r = await request(h + path, { cookies: true, timeout: 20000 });
        if (r.ok) return JSON.parse(r.data);
        err = new HttpError(`HTTP ${r.status}`, r.status);
      } catch (e) { err = e; }
    }
    throw err;
  };
  const [a, q] = await Promise.all([get('annual'), get('quarterly').catch(() => null)]);
  return [a, q];
}

/** Symbol search: ISIN, name or ticker. */
async function search(q) {
  const p = `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&enableFuzzyQuery=false`;
  const j = await getFromAnyHost(p, { timeout: 10000 });
  return (j.quotes || []).filter((x) => x.symbol).map((x) => ({
    symbol: x.symbol,
    name: x.longname || x.shortname || x.symbol,
    exchange: x.exchange || '',
    exchangeName: x.exchDisp || '',
    quoteType: x.quoteType || '',
  }));
}

// --- earnings via quoteSummary (needs cookie + crumb) ---
let crumb = null;
let crumbAt = 0;
async function getCrumb() {
  if (crumb && Date.now() - crumbAt < 6 * 3600e3) return crumb;
  await request('https://fc.yahoo.com', { cookies: true, timeout: 10000, retries: 0 }).catch(() => {});
  const r = await request('https://query1.finance.yahoo.com/v1/test/getcrumb', { cookies: true, timeout: 10000 });
  if (!r.ok || !r.data || r.data.length > 40 || /</.test(r.data)) throw new HttpError('Kein Yahoo-Crumb', r.status);
  crumb = r.data.trim();
  crumbAt = Date.now();
  return crumb;
}

async function nextEarnings(symbol) {
  const c = await getCrumb();
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=calendarEvents&crumb=${encodeURIComponent(c)}`;
  const r = await request(url, { cookies: true, timeout: 10000 });
  if (!r.ok) return null;
  const raw = JSON.parse(r.data)?.quoteSummary?.result?.[0]?.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
  return raw ? raw * 1000 : null;
}

/** quoteSummary with the earnings calendar and the last quarters (estimates vs. actual). */
async function earningsInfo(symbol) {
  const c = await getCrumb();
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=calendarEvents,earnings&crumb=${encodeURIComponent(c)}`;
  const r = await request(url, { cookies: true, timeout: 10000 });
  if (!r.ok) throw new HttpError(`Yahoo-Quartalsdaten: HTTP ${r.status}`, r.status);
  return JSON.parse(r.data)?.quoteSummary?.result?.[0] || null;
}

/** Company website (assetProfile) or fund family (fundProfile), used to find the logo. */
async function profile(symbol) {
  const c = await getCrumb();
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=assetProfile,fundProfile,quoteType&crumb=${encodeURIComponent(c)}`;
  const r = await request(url, { cookies: true, timeout: 10000 });
  if (!r.ok) throw new HttpError(`Yahoo-Profil: HTTP ${r.status}`, r.status);
  const res = JSON.parse(r.data)?.quoteSummary?.result?.[0] || {};
  return { website: res.assetProfile?.website || '', family: res.fundProfile?.family || '', longName: res.quoteType?.longName || '' };
}

/** Company figures, per-share results vs. estimate and the analysts' estimates. */
async function fundamentals(symbol) {
  const c = await getCrumb();
  const modules = 'financialData,summaryDetail,defaultKeyStatistics,earningsHistory,earningsTrend,assetProfile,earnings';
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}&crumb=${encodeURIComponent(c)}`;
  const r = await request(url, { cookies: true, timeout: 12000 });
  if (!r.ok) throw new HttpError(`Yahoo-Kennzahlen: HTTP ${r.status}`, r.status);
  return JSON.parse(r.data)?.quoteSummary?.result?.[0] || null;
}

module.exports = { chart, daily, bars, accounts, search, nextEarnings, earningsInfo, profile, fundamentals, parseChart };
