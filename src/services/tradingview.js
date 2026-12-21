'use strict';
/**
 * TradingView public endpoints: the economic calendar and the screener (earnings dates and
 * figures). Not an official API; failures are reported, never fatal.
 */
const { getJson, request } = require('./http');
const { TV_DATES, TV_FIGURES } = require('../core/earnings');

const HEADERS = { Origin: 'https://www.tradingview.com', Referer: 'https://www.tradingview.com/' };

// screener endpoints per exchange prefix, used when the global endpoint fails
const MARKETS = {
  NASDAQ: 'america', NYSE: 'america', AMEX: 'america', NYSEARCA: 'america', OTC: 'america', CBOE: 'america',
  XETR: 'germany', FWB: 'germany', GETTEX: 'germany', TRADEGATE: 'germany', SWB: 'germany',
  LSE: 'uk', LSIN: 'uk', HKEX: 'hongkong', EURONEXT: 'euronext', SIX: 'switzerland', TSE: 'japan',
  TSX: 'canada', ASX: 'australia', OMXCOP: 'denmark', OMXSTO: 'sweden', OMXHEX: 'finland', OSL: 'norway',
  BME: 'spain', MIL: 'italy', WSE: 'poland', SSE: 'china', SZSE: 'china', KRX: 'korea', TWSE: 'taiwan', NSE: 'india',
};

async function economicCalendar(fromMs, toMs, countries) {
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, '.000Z');
  const url = `https://economic-calendar.tradingview.com/events?from=${iso(fromMs)}&to=${iso(toMs)}&countries=${countries.join(',')}`;
  const j = await getJson(url, { headers: HEADERS, timeout: 20000 });
  if (!Array.isArray(j?.result)) throw new Error('Unerwartete Antwort vom TradingView-Kalender');
  return j.result;
}

async function scanOnce(market, tickers, columns) {
  const r = await request(`https://scanner.tradingview.com/${market}/scan`, {
    method: 'POST', timeout: 15000, retries: 1,
    body: JSON.stringify({ symbols: { tickers, query: { types: [] } }, columns }),
    headers: { ...HEADERS, 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  if (r.status === 400) {
    const e = new Error('TradingView-Screener lehnt die Anfrage ab: ' + String(r.data || '').slice(0, 120));
    e.status = 400;
    throw e;
  }
  if (!r.ok) { const e = new Error(`TradingView-Screener: HTTP ${r.status}`); e.status = r.status; throw e; }
  const j = JSON.parse(r.data);
  const out = {};
  for (const row of Array.isArray(j?.data) ? j.data : []) {
    if (row?.s) out[row.s] = Object.fromEntries(columns.map((c, i) => [c, row.d?.[i]]));
  }
  return out;
}

/** Unknown columns make the screener answer 400: find the valid ones by halving the list. */
async function scanColumns(market, tickers, columns, depth = 0) {
  try {
    return { data: await scanOnce(market, tickers, columns), valid: columns };
  } catch (e) {
    if (e.status !== 400 || depth > 6) throw e;
    if (columns.length <= 1) return { data: {}, valid: [] };
    const mid = Math.ceil(columns.length / 2);
    const a = await scanColumns(market, tickers, columns.slice(0, mid), depth + 1);
    const b = await scanColumns(market, tickers, columns.slice(mid), depth + 1);
    const data = { ...a.data };
    for (const [t, v] of Object.entries(b.data)) data[t] = { ...(data[t] || {}), ...v };
    return { data, valid: [...a.valid, ...b.valid] };
  }
}

/** Global endpoint first; if it fails for another reason, one request per market. */
async function scan(tickers, columns) {
  try {
    return await scanColumns('global', tickers, columns);
  } catch (e) {
    if (e.status === 400) throw e;
    const groups = {};
    for (const t of tickers) { const m = MARKETS[t.split(':')[0]]; if (m) (groups[m] ||= []).push(t); }
    const data = {};
    let valid = columns, ok = false, lastErr = e;
    for (const [m, list] of Object.entries(groups)) {
      try { const r = await scanColumns(m, list, columns); Object.assign(data, r.data); valid = r.valid; ok = true; } catch (err) { lastErr = err; }
    }
    if (!ok) throw lastErr;
    return { data, valid };
  }
}

/**
 * Earnings dates and, where TradingView has them, estimates and the last surprise.
 * @param {string[]} tickers  e.g. ["NASDAQ:NVDA","XETR:SAP"]
 * @returns {{data: Object<string, object>, columns: string[]}}
 */
async function earnings(tickers, { figures = true } = {}) {
  if (!tickers.length) return { data: {}, columns: [] };
  const dates = await scan(tickers, TV_DATES);
  let figs = { data: {}, valid: [] };
  const found = Object.keys(dates.data);
  if (figures && found.length) {
    try { figs = await scan(found, TV_FIGURES); } catch { /* the dates alone are useful */ }
  }
  const data = {};
  for (const t of new Set([...found, ...Object.keys(figs.data)])) data[t] = { ...(dates.data[t] || {}), ...(figs.data[t] || {}) };
  return { data, columns: [...dates.valid, ...figs.valid] };
}

/** Kept for compatibility: { ticker: next earnings in ms }. */
async function nextEarnings(tickers) {
  const { data } = await earnings(tickers, { figures: false });
  const out = {};
  for (const [t, v] of Object.entries(data)) { const ts = Number(v.earnings_release_next_date); if (ts > 0) out[t] = ts * 1000; }
  return out;
}

/**
 * Screener query with a filter, e.g. the largest companies of one industry.
 * @returns {object[]} rows as column -> value
 */
async function screen({ market = 'america', filter = [], columns, range = [0, 40], sortBy = 'market_cap_basic' }) {
  const r = await request(`https://scanner.tradingview.com/${market}/scan`, {
    method: 'POST', timeout: 15000, retries: 1,
    body: JSON.stringify({ filter, options: { lang: 'en' }, markets: [market], symbols: { query: { types: [] }, tickers: [] }, columns, sort: { sortBy, sortOrder: 'desc' }, range }),
    headers: { ...HEADERS, 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  if (!r.ok) { const e = new Error(`TradingView-Screener: HTTP ${r.status}`); e.status = r.status; throw e; }
  const j = JSON.parse(r.data);
  return (Array.isArray(j?.data) ? j.data : []).map((row) => ({ ticker: row?.s, ...Object.fromEntries(columns.map((c, i) => [c, row?.d?.[i]])) }));
}

module.exports = { economicCalendar, earnings, nextEarnings, scan, screen, MARKETS };
