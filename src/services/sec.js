'use strict';
/**
 * Annual and quarterly reports of US companies, straight from the US securities regulator (SEC
 * EDGAR). Free and without a key; the SEC asks programs to introduce themselves and to stay
 * below ten requests per second.
 */
const { request } = require('./http');
const { tickerMap } = require('../core/sec');

const VERSION = require('../../package.json').version;
const HEADERS = { 'User-Agent': `Depotwatch/${VERSION} (https://github.com/Ton107/depotwatch; 151773527+Ton107@users.noreply.github.com)`, Accept: 'application/json' };

/** Ticker -> number of the company; the list is kept for two weeks in `cache.tickers`. */
async function cikOf(ticker, cache, save) {
  const t = String(ticker || '').toUpperCase();
  const old = cache?.tickers;
  if (old && Date.now() - old.at < 14 * 864e5 && (old.map[t] || Date.now() - old.at < 864e5)) return old.map[t] || null;
  const r = await request('https://www.sec.gov/files/company_tickers.json', { headers: HEADERS, timeout: 20000 });
  if (!r.ok) throw new Error(`Firmenliste nicht erreichbar (HTTP ${r.status})`);
  const map = tickerMap(JSON.parse(r.data));
  if (cache) { cache.tickers = { at: Date.now(), map }; save?.(); }
  return map[t] || null;
}

/** All tagged figures of all reports of a company. */
async function facts(ticker, cache, save) {
  const cik = await cikOf(ticker, cache, save);
  if (!cik) throw new Error('kein US-Berichtspflichtiger');
  const r = await request(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`, { headers: HEADERS, timeout: 45000 });
  if (r.status === 404) throw new Error('keine Berichte in Tabellenform');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.data);
}

module.exports = { facts, cikOf };
