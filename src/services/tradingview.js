'use strict';
/**
 * TradingView public endpoints: the economic calendar and the screener (next earnings dates).
 * Not an official API; failures are reported, never fatal.
 */
const { getJson, request } = require('./http');

const HEADERS = { Origin: 'https://www.tradingview.com', Referer: 'https://www.tradingview.com/' };

async function economicCalendar(fromMs, toMs, countries) {
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, '.000Z');
  const url = `https://economic-calendar.tradingview.com/events?from=${iso(fromMs)}&to=${iso(toMs)}&countries=${countries.join(',')}`;
  const j = await getJson(url, { headers: HEADERS, timeout: 20000 });
  if (!Array.isArray(j?.result)) throw new Error('Unerwartete Antwort vom TradingView-Kalender');
  return j.result;
}

/** @param {string[]} symbols e.g. ["NASDAQ:NVDA","XETR:SAP"] -> { symbol: ms } */
async function nextEarnings(symbols) {
  if (!symbols.length) return {};
  const body = JSON.stringify({
    symbols: { tickers: symbols, query: { types: [] } },
    columns: ['earnings_release_next_date', 'earnings_release_date'],
  });
  const r = await request('https://scanner.tradingview.com/global/scan', {
    method: 'POST', body, timeout: 15000,
    headers: { ...HEADERS, 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`TradingView-Screener: HTTP ${r.status}`);
  const j = JSON.parse(r.data);
  const out = {};
  for (const row of Array.isArray(j?.data) ? j.data : []) {
    const ts = Number(row?.d?.[0]);
    if (row?.s && ts > 0) out[row.s] = ts * 1000;
  }
  return out;
}

module.exports = { economicCalendar, nextEarnings };
