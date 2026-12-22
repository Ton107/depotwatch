'use strict';
/**
 * Headlines from the Google News RSS search feed. Only titles, links, dates and source names
 * are used; article texts are never downloaded.
 */
const { request } = require('./http');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENT[e.toLowerCase()] ?? m;
    })
    .replace(/<[^>]+>/g, '')
    .trim();
}

function tag(item, name) {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
}

function parseRss(xml) {
  const items = String(xml || '').match(/<item>[\s\S]*?<\/item>/gi) || [];
  return items.map((it) => ({
    title: tag(it, 'title'),
    url: tag(it, 'link'),
    date: (() => { const d = Date.parse(tag(it, 'pubDate')); return Number.isFinite(d) ? new Date(d).toISOString() : ''; })(),
    source: tag(it, 'source'),
  })).filter((x) => x.title && /^https?:\/\//.test(x.url));
}

const LOCALES = {
  de: { hl: 'de', gl: 'DE', ceid: 'DE:de', stock: 'Aktie' },
  en: { hl: 'en-US', gl: 'US', ceid: 'US:en', stock: 'stock' },
};

/**
 * @param {string} name   instrument name
 * @param {{assetClass?:string, lang?:string, days?:number, day?:string, span?:[number,number], from?:string, to?:string, query?:string, max?:number}} opts
 *   day + span: around one day; from + to: a period; query: search words instead of the name
 */
async function headlines(name, opts = {}) {
  const L = LOCALES[opts.lang] || LOCALES.de;
  const clean = String(name).replace(/\((acc|dist|adr|a|b|c)\)/gi, '').replace(/\s+/g, ' ').trim();
  const topic = opts.topic === 'earnings' ? (opts.lang === 'en' ? ' (earnings OR results OR guidance OR outlook)' : ' (Quartalszahlen OR Zahlen OR Prognose OR Ausblick)') : '';
  const q = opts.query || (opts.assetClass === 'STOCK' && !topic ? `"${clean}" ${L.stock}` : `"${clean}"`) + topic;
  // a past day: search the day itself and the day before (news from the evening before often explains the move)
  const shift = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const [a, b] = Array.isArray(opts.span) ? opts.span : [-2, 1];
  const when = opts.from && opts.to ? ` after:${shift(opts.from, -1)} before:${shift(opts.to, 1)}` : opts.day ? ` after:${shift(opts.day, a)} before:${shift(opts.day, b)}` : ` when:${opts.days || 7}d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + when)}&hl=${L.hl}&gl=${L.gl}&ceid=${L.ceid}`;
  const r = await request(url, { timeout: 15000 });
  if (!r.ok) throw new Error(`Google News: HTTP ${r.status}`);
  return parseRss(r.data)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, opts.max || 8);
}

module.exports = { headlines, parseRss, decode };
