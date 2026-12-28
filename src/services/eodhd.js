'use strict';
/**
 * EODHD, the whole All-In-One plan: fundamentals, prices, news with texts and sentiment, calendars,
 * insider trades, filings, revenue by segment, funds, screener and macro data.
 *
 * Every function gets `call(url, {cost, timeout})` from the engine, which adds the user's key and
 * counts the calls. The functions return plain records; what the server leaves out stays empty.
 * Formats: github.com/EodHistoricalData/EODHD-openapi and the documentation on eodhd.com.
 */
const { fromEodhd } = require('../core/company');

const BASE = 'https://eodhd.com/api';
const enc = encodeURIComponent;
const ok = Number.isFinite;
const num = (v) => { if (typeof v === 'number') return ok(v) ? v : undefined; if (typeof v === 'string' && v.trim() && !/^(null|none|na|n\/a|nan|-)$/i.test(v.trim())) { const n = Number(v); return ok(n) ? n : undefined; } return undefined; };
const text = (v, n = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dayOf = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !s.startsWith('0000') ? s : ''; };
const rowsOf = (j) => (Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : []);
const OPT = (cost, timeout) => ({ cost, keyParam: 'api_token', ...(timeout ? { timeout } : {}) });
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// ------------------------------------------------------------------ symbols

/** Yahoo suffix -> EODHD exchange */
const EXCHANGE = {
  DE: 'XETRA', F: 'F', SG: 'STU', MU: 'MU', BE: 'BE', DU: 'DU', HM: 'HM', HA: 'HA', L: 'LSE', PA: 'PA', AS: 'AS', BR: 'BR', LS: 'LS', MC: 'MC', MI: 'MI', SW: 'SW', VI: 'VI', IR: 'IR',
  CO: 'CO', ST: 'ST', OL: 'OL', HE: 'HE', IC: 'IC', WA: 'WAR', PR: 'PR', BD: 'BUD', AT: 'AT', RO: 'RO', TO: 'TO', V: 'V', NE: 'NEO', MX: 'MX', SA: 'SA', BA: 'BA', SN: 'SN',
  HK: 'HK', SS: 'SHG', SZ: 'SHE', KS: 'KO', KQ: 'KQ', TW: 'TW', TWO: 'TWO', AX: 'AU', TA: 'TA', JO: 'JSE', KL: 'KLSE', BK: 'BK', JK: 'JK',
};
const INDEX = { '^GSPC': 'GSPC', '^NDX': 'NDX', '^IXIC': 'IXIC', '^DJI': 'DJI', '^GDAXI': 'GDAXI', '^STOXX50E': 'STOXX50E', '^VIX': 'VIX', '^RUT': 'RUT', '^N225': 'N225', '^FTSE': 'FTSE' };
/** Live streams: exchanges of the European feed (Cboe Europe). */
const EU_LIVE = new Set(['XETRA', 'LSE', 'PA', 'AS', 'BR', 'LS', 'MC', 'MI', 'SW', 'VI', 'IR', 'CO', 'ST', 'OL', 'HE', 'WAR', 'PR', 'BUD']);

/** Yahoo symbol -> { code, kind: 'stock'|'index'|'forex'|'crypto', currency? } or null */
function resolve(yahoo) {
  const y = String(yahoo || '').trim();
  if (!y) return null;
  if (INDEX[y]) return { code: `${INDEX[y]}.INDX`, kind: 'index' };
  if (y.startsWith('^') || y.includes('=F')) return null;
  const fx = y.match(/^([A-Z]{6})=X$/);
  if (fx) return { code: `${fx[1]}.FOREX`, kind: 'forex' };
  const cc = y.match(/^([A-Z0-9]{2,10})-(USD|EUR)$/);
  if (cc) return { code: `${cc[1]}-USD.CC`, kind: 'crypto', currency: 'USD' };
  const m = y.match(/^(.+?)\.([A-Z]{1,3})$/);
  if (!m) return { code: `${y}.US`, kind: 'stock' };
  return EXCHANGE[m[2]] ? { code: `${m[1]}.${EXCHANGE[m[2]]}`, kind: 'stock' } : null;
}
const codeOf = (yahoo) => resolve(yahoo)?.code || null;
/** EODHD code -> Yahoo symbol */
const BACK = Object.fromEntries(Object.entries(EXCHANGE).map(([y, e]) => [e, y]));
function toYahoo(code, exchange) {
  const e = String(exchange || '').toUpperCase();
  if (!e || /^(US|NYSE|NASDAQ|AMEX|NYSE ARCA|NYSE MKT|BATS)$/.test(e)) return String(code);
  return BACK[e] ? `${code}.${BACK[e]}` : null;
}
/** Which live stream carries a value: { feed, symbol } or null. */
function liveOf(yahoo) {
  const r = resolve(yahoo);
  if (!r) return null;
  if (r.kind === 'forex') return { feed: 'forex', symbol: r.code.replace('.FOREX', '') };
  if (r.kind === 'crypto') return { feed: 'crypto', symbol: r.code.replace('.CC', '') };
  if (r.kind !== 'stock') return null;
  if (r.code.endsWith('.US')) return { feed: 'us', symbol: r.code.slice(0, -3) };
  return EU_LIVE.has(r.code.split('.').pop()) ? { feed: 'eu', symbol: r.code } : null;
}

// ------------------------------------------------------------------ company

const hasAccounts = (j) => Object.keys(j?.Financials?.Income_Statement?.yearly || {}).length > 0 || Object.keys(j?.Financials?.Income_Statement?.quarterly || {}).length > 0;

/**
 * The whole fundamentals record, kept for five minutes. The current version of the interface comes first; if it does not
 * answer, the older address with the same content. A second listing without accounts leads to the
 * main listing.
 */
const recent = new Map(); // code -> { at, p }: the overview card and the company page share one download
function raw(code, call) {
  const hit = recent.get(code);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.p;
  const p = load(code, call);
  recent.set(code, { at: Date.now(), p });
  p.catch(() => recent.delete(code));
  if (recent.size > 12) recent.delete(recent.keys().next().value);
  return p;
}
/** Drops the downloads of the last minutes, for example after a new key. */
const forget = () => recent.clear();
async function load(code, call) {
  const get = async (c) => {
    try { return await call(`${BASE}/v1.1/fundamentals/${enc(c)}?fmt=json`, OPT(10, 45000)); } catch (e) {
      if (e.kind === 'limit' || e.kind === 'auth') throw e;
      // out of calls for the second try: the first answer is the reason that counts
      return call(`${BASE}/fundamentals/${enc(c)}?fmt=json`, OPT(10, 45000)).catch((again) => { throw again.kind === 'limit' ? e : again; });
    }
  };
  let j = await get(code);
  const main = j?.General?.PrimaryTicker;
  if (j && typeof j === 'object' && !hasAccounts(j) && !j.ETF_Data && main && main !== code) {
    const k = await get(main).catch(() => null);
    if (hasAccounts(k)) j = { ...k, General: { ...k.General, ListingCurrency: j.General?.CurrencyCode } };
  }
  return j;
}
async function company(code, call) {
  const j = await raw(code, call);
  if (!j || typeof j !== 'object' || (!j.General && !j.Highlights)) return null;
  return { json: j, part: fromEodhd(j) };
}

/** Funds: costs, regions, sectors and holdings. */
function parseEtf(j) {
  const E = j?.ETF_Data;
  if (!E || typeof E !== 'object') return null;
  const weights = (o) => Object.entries(o || {}).map(([name, x]) => ({ name, pct: num(x?.['Equity_%']) ?? num(x) })).filter((x) => ok(x.pct) && x.pct > 0).sort((a, b) => b.pct - a.pct);
  const holdings = (o) => Object.values(o || {}).map((h) => ({ code: text(h.Code, 20), exchange: text(h.Exchange, 10), name: text(h.Name, 80), sector: text(h.Sector, 40), country: text(h.Country, 40), pct: num(h['Assets_%']) })).filter((h) => h.name && ok(h.pct) && h.pct > 0).sort((a, b) => b.pct - a.pct);
  const all = holdings(E.Holdings), top = holdings(E.Top_10_Holdings);
  return {
    name: text(j.General?.Name, 100), index: text(E.Index_Name, 120), isin: text(E.ISIN, 12), cost: num(E.NetExpenseRatio) !== undefined ? num(E.NetExpenseRatio) * 100 : num(E.Ongoing_Charge), assets: num(E.TotalAssets),
    regions: weights(E.World_Regions), sectors: weights(E.Sector_Weights), holdings: all.length >= top.length ? all : top, complete: all.length > 10,
    updated: dayOf(j.General?.UpdatedAt),
  };
}
async function etf(code, call) { return parseEtf(await call(`${BASE}/fundamentals/${enc(code)}?fmt=json&filter=General,ETF_Data`, OPT(10, 60000))); }

// ------------------------------------------------------------------ prices

/** A bar whose high and low enclose open and close, whatever the source left out. */
const bar = (t, o, h, l, c, v) => { const a = o > 0 ? o : c; return { t, o: a, h: Math.max(h > 0 ? h : 0, a, c), l: Math.min(l > 0 ? l : Infinity, a, c), c, v }; };
const barsOf = (j) => rowsOf(j).map((x) => [num(x.timestamp) !== undefined ? num(x.timestamp) * 1000 : Date.parse(dayOf(x.date) + 'T00:00:00Z'), num(x.open), num(x.high), num(x.low), num(x.close), num(x.volume)])
  .filter(([t, , , , c]) => ok(t) && c > 0).map((x) => bar(...x)).sort((a, b) => a.t - b.t);

/** Daily bars as traded (not adjusted for splits). */
async function daily(code, from, call) { return barsOf(await call(`${BASE}/eod/${enc(code)}?from=${from}&period=d&order=a&fmt=json`, OPT(1, 30000))); }
async function splits(code, call) {
  return rowsOf(await call(`${BASE}/splits/${enc(code)}?from=1990-01-01&fmt=json`, OPT(1))).map((x) => {
    const [a, b] = String(x.split || '').split('/').map(Number);
    return [dayOf(x.date), a / b];
  }).filter(([d, f]) => d && ok(f) && f > 0);
}
async function dividends(code, call, from = '2000-01-01') {
  return rowsOf(await call(`${BASE}/div/${enc(code)}?from=${from}&fmt=json`, OPT(1))).map((x) => ({ day: dayOf(x.date), pay: dayOf(x.paymentDate), value: num(x.value), currency: text(x.currency, 3) })).filter((x) => x.day && ok(x.value));
}
/** 1m, 5m or 1h bars between two times (ms). Days that are still running may be missing. */
async function intraday(code, interval, from, to, call) { return barsOf(await call(`${BASE}/intraday/${enc(code)}?interval=${interval}&from=${Math.floor(from / 1000)}&to=${Math.floor(to / 1000)}&fmt=json`, OPT(5, 30000))); }
/** Quotes with a delay of 15 to 20 minutes for many values at once. */
async function quotes(codes, call) {
  const out = {};
  for (let i = 0; i < codes.length; i += 15) {
    const [first, ...rest] = codes.slice(i, i + 15);
    const j = await call(`${BASE}/real-time/${enc(first)}?fmt=json${rest.length ? '&s=' + rest.map(enc).join(',') : ''}`, OPT(1 + rest.length));
    // some answers name the value without its exchange
    const asked = (c) => codes.find((k) => k.toUpperCase() === String(c).toUpperCase()) || codes.find((k) => k.split('.')[0].toUpperCase() === String(c).toUpperCase()) || c;
    for (const x of Array.isArray(j) ? j : [j]) if (x?.code && ok(num(x.close))) out[asked(x.code)] = { price: num(x.close), prevClose: num(x.previousClose), time: num(x.timestamp) * 1000 || 0, open: num(x.open), high: num(x.high), low: num(x.low), volume: num(x.volume) };
  }
  return out;
}
/** Closed one-minute bars of the running session (live service). */
async function minuteBars(feed, symbol, call) {
  const j = await call(`https://ws.eodhistoricaldata.com/history?market=${feed}&symbol=${enc(symbol)}`, OPT(0));
  return (Array.isArray(j) ? j : []).filter((x) => ok(num(x?.t)) && num(x.c) > 0).map((x) => bar(num(x.t), num(x.o), num(x.h), num(x.l), num(x.c), num(x.v)));
}

// ------------------------------------------------------------------ news

function parseNews(j) {
  return rowsOf(j).map((x) => ({
    title: text(x.title, 300), url: /^https?:\/\//.test(x.link || '') ? x.link : '', date: ok(Date.parse(x.date)) ? new Date(Date.parse(x.date)).toISOString() : '',
    content: String(x.content || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), symbols: rowsOf(x.symbols), tags: rowsOf(x.tags).map((t) => text(t, 40)),
    polarity: num(x.sentiment?.polarity), source: (() => { try { return new URL(x.link).hostname.replace(/^www\./, ''); } catch { return ''; } })(),
  })).filter((x) => x.title).sort((a, b) => b.date.localeCompare(a.date));
}
async function news(code, { from, to, limit = 30 } = {}, call) {
  return parseNews(await call(`${BASE}/news?s=${enc(code)}&limit=${limit}&offset=0${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}&fmt=json`, OPT(5, 30000)));
}
/** Daily tone of the news, -1 to +1, oldest first. */
async function sentiment(code, from, to, call) {
  const j = await call(`${BASE}/sentiments?s=${enc(code)}&from=${from}&to=${to}&fmt=json`, OPT(10));
  const list = j && typeof j === 'object' && !Array.isArray(j) ? Object.values(j)[0] : [];
  return rowsOf(list).map((x) => ({ day: dayOf(x.date), n: num(x.count) || 0, v: num(x.normalized) })).filter((x) => x.day && ok(x.v)).sort((a, b) => a.day.localeCompare(b.day));
}

// ------------------------------------------------------------------ calendars

async function earnings(codes, call) {
  const j = await call(`${BASE}/calendar/earnings?symbols=${codes.map(enc).join(',')}&fmt=json`, OPT(1));
  const out = {};
  for (const x of j?.earnings || []) {
    const day = dayOf(x.report_date); if (!x.code || !day) continue;
    (out[x.code] ||= []).push({ day, end: dayOf(x.date), when: /before/i.test(x.before_after_market || '') ? 'vor Börsenstart' : /after/i.test(x.before_after_market || '') ? 'nach Börsenschluss' : '', actual: num(x.actual), estimate: num(x.estimate), pct: num(x.percent), currency: text(x.currency, 3) });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.day.localeCompare(b.day));
  return out;
}
async function upcomingDividends(code, from, call) {
  return rowsOf(await call(`${BASE}/calendar/dividends?filter%5Bsymbol%5D=${enc(code)}&filter%5Bdate_from%5D=${from}&fmt=json`, OPT(1))).map((x) => ({ day: dayOf(x.date), value: num(x.amount), currency: text(x.currency, 3) })).filter((x) => x.day);
}

// ------------------------------------------------------------------ insiders, politics, filings, segments (US)

/** Open-market trades of insiders from Form 4: purchases (P) and sales (S), one line per person and day. */
function parseForm4(j) {
  const by = new Map();
  for (const f of rowsOf(j)) {
    const plan = rowsOf(f.footnotes).some((n) => /10b5-1/i.test(n?.text || '')); // sold after a plan fixed in advance
    for (const x of f.non_derivative || []) {
      if (!/^[PS]$/.test(x.transaction_code || '')) continue;
      const day = dayOf(x.transaction_date) || dayOf(f.filed_at), shares = num(x.shares_amount) || 0, price = num(x.price_per_share) || 0;
      const k = `${x.reporting_owner_name}|${day}|${x.transaction_code}`;
      const r = by.get(k) || { day, filed: dayOf(f.filed_at), name: personName(x.reporting_owner_name), role: text(x.officer_title, 60) || (x.is_director ? 'Aufsichtsrat' : x.is_ten_percent_owner ? 'Großaktionär' : 'Insider'), buy: x.transaction_code === 'P', shares: 0, value: 0, ...(plan ? { plan: true } : {}) };
      r.shares += shares; r.value += num(x.total_value) ?? shares * price;
      by.set(k, r);
    }
  }
  return [...by.values()].sort((a, b) => b.day.localeCompare(a.day));
}
/** "LEVINSON ARTHUR D" -> "Arthur D Levinson" */
function personName(s) {
  const p = text(s, 60).split(' ');
  if (p.length < 2 || /[a-z]/.test(s)) return text(s, 60);
  return [...p.slice(1), p[0]].map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
}
async function insiders(code, call) { return parseForm4(await call(`${BASE}/sec-filings/${enc(code)}/form4?page%5Blimit%5D=60&fmt=json`, OPT(10, 30000))); }

/** Trades of members of the US Congress, as disclosed. */
function parseCongress(j) {
  return rowsOf(j).map((x) => ({
    day: dayOf(x.transaction?.transaction_date), disclosed: dayOf(x.transaction?.disclosure_date), name: text(x.member?.full_name, 60), party: { Democrat: 'Demokraten', Republican: 'Republikaner' }[x.member?.party] || text(x.member?.party, 20), chamber: x.chamber === 'senate' ? 'Senat' : 'Repräsentantenhaus', state: text(x.member?.state, 2),
    type: { purchase: 'Kauf', sale: 'Verkauf', exchange: 'Tausch' }[x.transaction?.type] || text(x.transaction?.type, 12), option: x.asset?.asset_type === 'StockOption', low: num(x.transaction?.amount_low), high: num(x.transaction?.amount_high), range: text(x.transaction?.amount_range, 40), url: /^https:\/\//.test(x.source?.filing_url || '') ? x.source.filing_url : '',
  })).filter((x) => x.day && x.name).sort((a, b) => b.day.localeCompare(a.day));
}
async function congress(ticker, call) { return parseCongress(await call(`${BASE}/congressional-trades?symbol=${enc(ticker.replace('-', '.'))}&page%5Blimit%5D=60`, OPT(10, 30000))); }

/** Mandatory reports about important events (Form 8-K) with their text. */
function parse8k(j) {
  return rowsOf(j).map((f) => ({ day: dayOf(f.filed_at), items: rowsOf(f.items), sections: rowsOf(f.item_sections).map((s) => ({ item: text(s.item, 8), title: text(s.title, 160), text: text(s.text, 2400) })).filter((s) => s.text && s.item !== '9.01') })).filter((f) => f.day && f.sections.length).sort((a, b) => b.day.localeCompare(a.day));
}
async function filings(code, call) { return parse8k(await call(`${BASE}/sec-filings/${enc(code)}/8k?page%5Blimit%5D=12&fmt=json`, OPT(10, 30000))); }

const MEMBERS = {
  US: 'USA', CN: 'China', TW: 'Taiwan', JP: 'Japan', DE: 'Deutschland', GB: 'Großbritannien', SG: 'Singapur', HK: 'Hongkong', KR: 'Südkorea', IN: 'Indien', IE: 'Irland', NL: 'Niederlande', FR: 'Frankreich', CA: 'Kanada', MX: 'Mexiko', BR: 'Brasilien', CH: 'Schweiz', IL: 'Israel',
  Americas: 'Amerika', Europe: 'Europa', EMEA: 'Europa, Nahost, Afrika', GreaterChina: 'China mit Hongkong und Taiwan', AsiaPacific: 'Asien-Pazifik', RestOfAsiaPacific: 'Übriges Asien-Pazifik', NonUs: 'Außerhalb der USA', OtherCountries: 'Übrige Länder', RestOfWorld: 'Rest der Welt', Product: 'Produkte', Service: 'Dienstleistungen', Other: 'Sonstiges', AllOther: 'Sonstiges',
};
function memberName(m) {
  const s = String(m || '').replace(/^[a-z0-9-]+:/i, '').replace(/(Segment)?Member$/, '');
  if (MEMBERS[s]) return MEMBERS[s];
  return text(s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/^I Phone$/, 'iPhone').replace(/^I Pad$/, 'iPad'), 60);
}
/**
 * Revenue by product or region for the last business years. The source does not say how long a
 * period is, so only business year ends count, with the largest value per name; subtotals are
 * dropped when the parts add up without them.
 * @param {{end:string, revenue:number}[]} years  newest first
 */
function parseSegments(j, years) {
  const rows = rowsOf(j).map((x) => ({ axis: /geograph/i.test(x.axis || '') ? 'region' : 'product', name: memberName(x.member), v: num(x.value), end: dayOf(x.period_end) })).filter((x) => x.end && x.v > 0 && x.name);
  const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 8 * 864e5;
  const out = {};
  for (const axis of ['product', 'region']) {
    const list = [];
    for (const y of (years || []).slice(0, 5)) {
      const m = new Map();
      for (const r of rows) if (r.axis === axis && near(r.end, y.end)) m.set(r.name, Math.max(m.get(r.name) || 0, r.v));
      let parts = [...m.entries()].map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v).slice(0, 14);
      if (parts.length < 2 || !(y.revenue > 0)) continue;
      const sum = (l) => l.reduce((s, x) => s + x.v, 0), fits = (l) => l.length > 1 && Math.abs(sum(l) / y.revenue - 1) < 0.03;
      if (!fits(parts) && sum(parts) > y.revenue * 1.03) {
        let best = null;
        for (let a = 0; a < parts.length && !best; a++) { const l = parts.filter((_, i) => i !== a); if (fits(l)) best = l; }
        for (let a = 0; a < parts.length && !best; a++) for (let b = a + 1; b < parts.length && !best; b++) { const l = parts.filter((_, i) => i !== a && i !== b); if (fits(l)) best = l; }
        if (!best) continue;
        parts = best;
      }
      if (sum(parts) < y.revenue * 0.5) continue;
      const rest = y.revenue - sum(parts);
      if (rest > y.revenue * 0.03) parts.push({ name: 'Nicht aufgeteilt', v: rest, rest: true });
      list.push({ end: y.end, year: y.end.slice(0, 4), revenue: y.revenue, parts });
    }
    if (list.length) out[axis] = list;
  }
  return Object.keys(out).length ? out : null;
}
async function segments(code, years, call) { return parseSegments(await call(`${BASE}/sec-companies/${enc(code)}/segments`, OPT(10, 30000)), years); }

// ------------------------------------------------------------------ screener

const SCREEN_FIELDS = new Set(['market_capitalization', 'earnings_share', 'dividend_yield', 'sector', 'industry', 'exchange', 'refund_1d_p', 'refund_5d_p', 'refund_ytd_p', 'pe', 'pb', 'ps', 'roe', 'beta', 'avgvol_50d']);
/** @param {{filters:[string,string,any][], signals?:string[], sort?:string, limit?:number}} q */
async function screener(q, call) {
  const filters = (q.filters || []).filter((f) => SCREEN_FIELDS.has(f[0]));
  const p = [`filters=${enc(JSON.stringify(filters))}`, `limit=${Math.min(100, q.limit || 50)}`, 'offset=0', 'fmt=json'];
  if (q.signals?.length) p.push(`signals=${q.signals.map(enc).join(',')}`);
  if (q.sort) p.push(`sort=${enc(q.sort)}`);
  const j = await call(`${BASE}/screener?${p.join('&')}`, OPT(5, 30000));
  return rowsOf(j).map((x) => ({
    code: text(x.code, 20), name: text(x.name, 80), exchange: text(x.exchange, 12), currency: text(x.currency_symbol, 4), sector: text(x.sector, 40), industry: text(x.industry, 60), marketCap: num(x.market_capitalization), eps: num(x.earnings_share), dividendYield: num(x.dividend_yield) !== undefined ? num(x.dividend_yield) * 100 : undefined,
    day: num(x.refund_1d_p), week: num(x.refund_5d_p), ytd: num(x.refund_ytd_p), price: num(x.adjusted_close),
  })).filter((x) => x.code);
}

// ------------------------------------------------------------------ macro

/** Yield curve by day: { day: { '3M': 3.6, '10Y': 4.1 } } */
function parseCurve(j) {
  const out = {};
  for (const x of rowsOf(j)) { const d = dayOf(x.date), r = num(x.rate); if (d && ok(r) && x.tenor) (out[d] ||= {})[String(x.tenor).toUpperCase()] = r; }
  return out;
}
async function yields(year, real, call) {
  const out = {};
  let url = `${BASE}/ust/${real ? 'real-yield-rates' : 'yield-rates'}?filter%5Byear%5D=${year}&page%5Blimit%5D=5000&fmt=json`;
  for (let i = 0; i < 6 && url; i++) {
    const j = await call(url, OPT(1, 30000));
    Object.assign(out, mergeDays(out, parseCurve(j)));
    const next = j?.links?.next;
    url = typeof next === 'string' && /^(https:\/\/eodhd\.com\/|\/)/.test(next) ? strip(new URL(next, 'https://eodhd.com').toString()) : null;
  }
  return out;
}
const mergeDays = (a, b) => Object.fromEntries(Object.entries(b).map(([d, x]) => [d, { ...(a[d] || {}), ...x }]));
/** Links to the next page can carry the key; it is added again by the engine. */
const strip = (u) => { const x = new URL(u); x.searchParams.delete('api_token'); return x.toString(); };

async function policyRates(bank, from, call) {
  return rowsOf(await call(`${BASE}/rates/policy-rates?filter%5Bcentral_bank%5D=${bank}&filter%5Bfrom%5D=${from}&page%5Blimit%5D=2000&fmt=json`, OPT(1))).map((x) => ({ day: dayOf(x.date), code: text(x.code, 24), rate: num(x.rate) })).filter((x) => x.day && ok(x.rate)).sort((a, b) => a.day.localeCompare(b.day));
}
async function fundingStress(from, call) {
  return rowsOf(await call(`${BASE}/spreads/funding-stress?filter%5Bfrom%5D=${from}&fmt=json`, OPT(1))).map((x) => ({ day: dayOf(x.date), code: text(x.code, 24), bps: num(x.value_bps) })).filter((x) => x.day && ok(x.bps)).sort((a, b) => a.day.localeCompare(b.day));
}
/** Stress in the market for corporate bonds (New York Fed), weekly: whole market, solid and risky borrowers. */
async function creditStress(call) {
  return rowsOf(await call(`${BASE}/credit-risk/corporate/cmdi?page%5Blimit%5D=1000&fmt=json`, OPT(1))).map((x) => ({ day: dayOf(x.as_of_date || x.date), v: num(x.market_cmdi), ig: num(x.ig_cmdi), hy: num(x.hy_cmdi) })).filter((x) => x.day && ok(x.v)).sort((a, b) => a.day.localeCompare(b.day));
}
/** Government bonds: country -> prefixes the source uses for it. */
const BOND_COUNTRIES = [['US', ['US']], ['DE', ['DE']], ['FR', ['FR']], ['IT', ['IT']], ['GB', ['UK', 'GB']], ['JP', ['JP']]];
const BOND_TENORS = ['2Y', '10Y', '30Y'];
/** Codes named in the documentation, in case the list of all bonds cannot be read. */
const BONDS_KNOWN = ['US2Y', 'US10Y', 'US30Y', 'DE10Y', 'UK10Y', 'GB10Y', 'JP10Y'];
async function bondCodes(call) { return rowsOf(await call(`${BASE}/exchange-symbol-list/GBOND?fmt=json`, OPT(1, 30000))).map((x) => text(x.Code, 12).toUpperCase()).filter((c) => /^[A-Z]{2}\d{1,2}[YM]$/.test(c)); }
/** Yield of a government bond by day in percent; it can be negative. */
async function bondYield(code, from, call) {
  return rowsOf(await call(`${BASE}/eod/${enc(code)}.GBOND?from=${from}&period=d&order=a&fmt=json`, OPT(1, 30000))).map((x) => [dayOf(x.date), num(x.close)]).filter(([d, v]) => d && ok(v) && Math.abs(v) < 60).sort((a, b) => a[0].localeCompare(b[0]));
}
async function economicEvents(country, from, to, call) {
  return rowsOf(await call(`${BASE}/economic-events?country=${country}&from=${from}&to=${to}&limit=1000&fmt=json`, OPT(1))).map((x) => ({ type: text(x.type, 80), comparison: text(x.comparison, 4), period: text(x.period, 12), country: text(x.country, 2), at: Date.parse(String(x.date || '').replace(' ', 'T') + 'Z'), actual: num(x.actual), previous: num(x.previous), estimate: num(x.estimate) })).filter((x) => x.type && ok(x.at));
}

// ------------------------------------------------------------------ account and search

async function search(q, call) {
  return rowsOf(await call(`${BASE}/search/${enc(q)}?limit=15&fmt=json`, OPT(1))).map((x) => ({ code: text(x.Code, 20), exchange: text(x.Exchange, 12), name: text(x.Name, 90), type: text(x.Type, 30), currency: text(x.Currency, 4), isin: text(x.ISIN, 12), primary: Boolean(x.isPrimary), prev: num(x.previousClose) })).filter((x) => x.code);
}
async function user(call) {
  const j = await call(`${BASE}/user?fmt=json`, OPT(0));
  const today = iso(Date.now());
  return { used: dayOf(j?.apiRequestsDate) && dayOf(j.apiRequestsDate) !== today ? 0 : num(j?.apiRequests), limit: num(j?.dailyRateLimit), extra: num(j?.extraLimit), paid: j?.subscriptionMode === 'paid' || /month|year/i.test(j?.subscriptionType || ''), type: text(j?.subscriptionType, 20), feeds: rowsOf(j?.availableDataFeeds).map((f) => text(f, 80)) };
}

module.exports = {
  BOND_COUNTRIES, BOND_TENORS, BONDS_KNOWN, bondCodes, bondYield,
  forget, BASE, EXCHANGE, resolve, codeOf, toYahoo, liveOf, company, raw, parseEtf, etf, barsOf, daily, splits, dividends, intraday, quotes, minuteBars, parseNews, news, sentiment, earnings, upcomingDividends,
  parseForm4, insiders, parseCongress, congress, parse8k, filings, parseSegments, segments, screener, parseCurve, yields, policyRates, fundingStress, creditStress, economicEvents, search, user,
};
