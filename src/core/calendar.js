'use strict';
/**
 * Economic calendar and earnings dates: normalizing and exporting.
 */

const pad = (n) => String(n).padStart(2, '0');
const localDay = (ms = Date.now()) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localTime = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// German names for the most common releases (the original stays in `orig`)
const NAMES = [
  [/core pce price index/i, 'Kern-PCE-Inflation'], [/pce price index/i, 'PCE-Inflation'],
  [/non ?-?farm payrolls/i, 'Arbeitsmarktbericht (Non-Farm Payrolls)'], [/unemployment rate/i, 'Arbeitslosenquote'],
  [/core inflation rate/i, 'Kerninflation'], [/^inflation rate/i, 'Inflationsrate'], [/core cpi/i, 'Kerninflation (CPI)'], [/\bcpi\b/i, 'Verbraucherpreise (CPI)'],
  [/\bppi\b|producer price/i, 'Erzeugerpreise (PPI)'], [/fomc minutes|fed minutes/i, 'Fed-Protokoll'], [/fomc economic projections/i, 'Fed-Projektionen'],
  [/\b(fed|fomc)\b.*rate decision/i, 'Fed-Zinsentscheid'], [/\becb\b.*rate decision/i, 'EZB-Zinsentscheid'], [/\bboj\b.*rate decision/i, 'BoJ-Zinsentscheid'],
  [/\bboe\b.*rate decision/i, 'BoE-Zinsentscheid'], [/\b(pboc|loan prime)\b/i, 'China-Leitzins'], [/\bsnb\b.*rate decision/i, 'SNB-Zinsentscheid'], [/interest rate decision/i, 'Zinsentscheid'], [/deposit facility rate/i, 'EZB-Einlagenzins'],
  [/gdp growth rate/i, 'BIP-Wachstum'], [/\bgdp\b/i, 'Bruttoinlandsprodukt'],
  [/ism manufacturing/i, 'ISM Industrie'], [/ism (services|non-manufacturing)/i, 'ISM Dienstleistungen'],
  [/manufacturing pmi/i, 'Einkaufsmanagerindex Industrie'], [/services pmi/i, 'Einkaufsmanagerindex Dienstleistungen'], [/composite pmi/i, 'Einkaufsmanagerindex gesamt'],
  [/retail sales/i, 'Einzelhandelsumsätze'], [/ifo business climate/i, 'Ifo-Geschäftsklima'], [/zew economic sentiment/i, 'ZEW-Konjunkturerwartungen'],
  [/michigan consumer sentiment/i, 'Verbraucherstimmung Uni Michigan'], [/consumer confidence/i, 'Verbrauchervertrauen'],
  [/jolts job openings/i, 'JOLTS offene Stellen'], [/initial jobless claims/i, 'Erstanträge Arbeitslosenhilfe'],
  [/durable goods orders/i, 'Auftragseingang langlebige Güter'], [/(\d+)-year (note|bond) auction/i, '$1-jährige Anleiheauktion'],
  [/balance of trade/i, 'Handelsbilanz'], [/industrial production/i, 'Industrieproduktion'], [/housing starts/i, 'Baubeginne'],
  [/existing home sales/i, 'Verkäufe bestehender Häuser'], [/new home sales/i, 'Neubauverkäufe'], [/personal income/i, 'Persönliche Einkommen'],
  [/personal spending/i, 'Konsumausgaben'], [/average hourly earnings/i, 'Stundenlöhne'], [/adp employment change/i, 'ADP-Beschäftigung'],
  [/fed chair .* speech|powell speech/i, 'Rede des Fed-Chefs'], [/ecb president .* speech|lagarde speech/i, 'Rede der EZB-Präsidentin'],
];
const SUFFIX = [[/\bMoM\b/, 'ggü. Vormonat'], [/\bYoY\b/, 'ggü. Vorjahr'], [/\bQoQ\b/, 'ggü. Vorquartal'], [/\bFlash\b|\bPrel\b/i, 'vorläufig'], [/\bFinal\b/i, 'endgültig']];
function germanTitle(title) {
  const t = String(title || '');
  const hit = NAMES.find(([re]) => re.test(t));
  if (!hit) return t;
  const m = t.match(hit[0]);
  const base = hit[1].replace('$1', m[1] || '');
  const extra = SUFFIX.filter(([re]) => re.test(t)).map(([, s]) => s);
  return extra.length ? `${base} (${extra.join(', ')})` : base;
}

const REGION_NAME = { US: 'USA', EU: 'Eurozone', DE: 'Deutschland', JP: 'Japan', GB: 'Großbritannien', UK: 'Großbritannien', CN: 'China', FR: 'Frankreich', IT: 'Italien', CH: 'Schweiz', CA: 'Kanada' };

/**
 * TradingView economic events -> calendar entries.
 * importance: -1 low, 0 medium, 1 high. We keep all high events of the chosen countries and
 * medium events for the US and the euro area (where markets react to them).
 */
function fromTradingView(result, { countries = ['US', 'EU', 'DE', 'JP', 'GB', 'CN'], mediumFor = ['US', 'EU'] } = {}) {
  const out = [];
  for (const x of Array.isArray(result) ? result : []) {
    if (!x || !countries.includes(x.country)) continue;
    if (!(x.importance === 1 || (x.importance === 0 && mediumFor.includes(x.country)))) continue;
    const ms = Date.parse(x.date);
    if (!Number.isFinite(ms)) continue;
    const unit = typeof x.unit === 'string' ? x.unit : '';
    const fmt = (v) => (v === null || v === undefined || v === '' ? '' : `${v}${unit}`);
    out.push({
      id: 'tv-' + (x.id || `${x.country}-${x.title}-${x.date}`),
      kind: 'macro',
      ts: ms,
      day: localDay(ms),
      time: localTime(ms),
      title: germanTitle(x.title).slice(0, 120),
      orig: String(x.title || '').slice(0, 120),
      region: x.country === 'GB' ? 'UK' : x.country,
      importance: x.importance === 1 ? 3 : 2,
      forecast: fmt(x.forecast),
      previous: fmt(x.previous),
      actual: fmt(x.actual),
      note: '',
    });
  }
  return dedupe(out);
}

/** Forex Factory weekly JSON (fallback source). */
function fromForexFactory(arr) {
  const REG = { USD: 'US', EUR: 'EU', JPY: 'JP', GBP: 'UK', CNY: 'CN', CHF: 'CH', CAD: 'CA' };
  const out = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    const region = REG[x?.country];
    if (!region) continue;
    if (!(x.impact === 'High' || (x.impact === 'Medium' && (region === 'US' || region === 'EU')))) continue;
    const ms = Date.parse(x.date);
    if (!Number.isFinite(ms)) continue;
    out.push({
      id: 'ff-' + region + '-' + x.title + '-' + x.date,
      kind: 'macro', ts: ms, day: localDay(ms), time: localTime(ms),
      title: germanTitle(x.title).slice(0, 120), orig: String(x.title || '').slice(0, 120), region,
      importance: x.impact === 'High' ? 3 : 2,
      forecast: x.forecast || '', previous: x.previous || '', actual: '', note: '',
    });
  }
  return dedupe(out);
}

/**
 * EODHD's economic events -> calendar entries. The source has no importance, so well-known
 * releases are sorted by name: 3 = moves markets, 2 = worth knowing (US and euro area only).
 */
const BIG = /rate decision|deposit facility|non ?-?farm payrolls|^(core )?(cpi|inflation rate)|core pce|^gdp growth rate|^gdp\b|ism (manufacturing|services|non-manufacturing)|fomc (minutes|economic projections)/i;
const MEDIUM = /unemployment rate|\bppi\b|producer price|pce price|retail sales|consumer confidence|consumer sentiment|jobless claims|durable goods|industrial production|zew economic|ifo business climate|(manufacturing|services|composite) pmi|jolts|adp employment|average hourly earnings|housing starts/i;
function fromEodhd(rows, { countries = ['US', 'EU', 'DE', 'JP', 'GB', 'CN'] } = {}) {
  const PER = { yoy: 'YoY', mom: 'MoM', qoq: 'QoQ' }, out = [], show = (v) => (Number.isFinite(v) ? String(v) : '');
  for (const x of rows || []) {
    const country = x.country === 'UK' ? 'GB' : x.country, title = `${x.type || ''}${PER[x.comparison] ? ' ' + PER[x.comparison] : ''}`;
    if (!countries.includes(country) || !Number.isFinite(x.at)) continue;
    const importance = BIG.test(x.type) ? 3 : MEDIUM.test(x.type) && ['US', 'EU'].includes(country) ? 2 : 0;
    if (!importance) continue;
    out.push({ id: `eod-${country}-${title}-${x.at}`, kind: 'macro', ts: x.at, day: localDay(x.at), time: localTime(x.at), title: germanTitle(title).slice(0, 120), orig: title.slice(0, 120), region: country === 'GB' ? 'UK' : country, importance, forecast: show(x.estimate), previous: show(x.previous), actual: show(x.actual), note: '' });
  }
  return dedupe(out);
}
function earningsEntry(key, name, ms) {
  return {
    id: `earn-${key}-${localDay(ms)}`, kind: 'earnings', key, ts: ms, day: localDay(ms), time: '',
    title: `Quartalszahlen ${name}`, region: 'Unternehmen', importance: 2, forecast: '', previous: '', actual: '', note: '',
  };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((e) => {
    const k = e.day + e.time + e.title;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => a.ts - b.ts);
}

function upcoming(events, nowMs = Date.now()) {
  const today = localDay(nowMs);
  return (events || []).filter((e) => e.day >= today).sort((a, b) => a.day.localeCompare(b.day) || (a.time || '99').localeCompare(b.time || '99'));
}

// What counts as a "top" macro event; the user picks from these in the settings.
const TOP_MACRO = {
  fed: { label: 'Fed', region: 'US', re: /(interest rate decision|fed funds|rate decision)/i },
  ezb: { label: 'EZB', region: 'EU', re: /(interest rate decision|deposit facility rate|main refinancing rate|rate decision)/i },
  boj: { label: 'BoJ', region: 'JP', re: /(interest rate decision|rate decision)/i },
  boe: { label: 'BoE', region: 'UK', re: /(interest rate decision|rate decision)/i },
  snb: { label: 'SNB', region: 'CH', re: /(interest rate decision|rate decision)/i },
  cpi: { label: 'US-Inflation', region: 'US', re: /(\bcpi\b|^(core )?inflation rate)/i },
  nfp: { label: 'US-Arbeitsmarkt', region: 'US', re: /non ?-?farm payrolls/i },
};
const TOP_DEFAULT = ['fed', 'ezb', 'boj'];

/**
 * Marks top events and sets the importance of earnings by position size.
 * - macro: one of the chosen releases (several lines released together count once)
 * - earnings: positions with at least `earningsWeight` % of the depot get three dots and are top
 * @param {object[]} events
 * @param {{top?: string[], earningsWeight?: number, weights?: Object<string, number>}} opts
 */
function rankEvents(events, { top = TOP_DEFAULT, earningsWeight = 5, weights = {} } = {}) {
  const taken = new Set();
  return (events || []).map((e) => {
    if (e.kind === 'earnings') {
      const w = e.key && !e.watch ? weights[e.key] : undefined;
      const big = Number.isFinite(w) && w >= earningsWeight;
      return { ...e, weight: w, importance: e.watch ? 1 : big ? 3 : 2, top: big, topWhy: big ? `${Math.round(w * 10) / 10} % deines Depots` : '' };
    }
    const text = `${e.orig || ''} ${e.title || ''}`;
    if (/minutes|protokoll|projection|speech|rede|statement|press conference|pressekonferenz/i.test(text)) return { ...e, top: false };
    const id = top.find((k) => TOP_MACRO[k] && TOP_MACRO[k].region === e.region && TOP_MACRO[k].re.test(e.orig || e.title));
    if (!id) return { ...e, top: false };
    const slot = `${id}|${e.day}|${e.time}`;
    if (taken.has(slot)) return { ...e, top: false };
    taken.add(slot);
    return { ...e, top: true, importance: 3, topWhy: TOP_MACRO[id].label };
  });
}

/** Filter by level: 'all', 'important' (three dots) or 'top'. */
function byLevel(events, level = 'all') {
  if (level === 'top') return events.filter((e) => e.top);
  if (level === 'important') return events.filter((e) => e.importance >= 3);
  return events;
}

function nextImportant(events, nowMs = Date.now()) {
  const list = upcoming(events, nowMs).filter((e) => e.kind === 'earnings' || e.ts >= nowMs - 30 * 60e3);
  return list.find((e) => e.importance >= 3) || list[0] || null;
}

// --- iCalendar export (RFC 5545) ---
function icsEscape(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function fold(line) {
  const out = [];
  let s = line;
  while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); }
  out.push(s);
  return out.join('\r\n');
}
function utcStamp(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}
function toIcs(events, { appName = 'Depotwatch' } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${appName}//Kalender//DE`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${appName}`];
  const now = utcStamp(Date.now());
  for (const e of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${icsEscape(e.id)}@depotwatch`);
    lines.push(`DTSTAMP:${now}`);
    if (e.time) {
      lines.push(`DTSTART:${utcStamp(e.ts)}`);
      lines.push(`DTEND:${utcStamp(e.ts + 30 * 60e3)}`);
    } else {
      const d = e.day.replace(/-/g, '');
      const next = new Date(Date.parse(e.day + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10).replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${d}`);
      lines.push(`DTEND;VALUE=DATE:${next}`);
    }
    lines.push(fold(`SUMMARY:${icsEscape((e.importance >= 3 ? '★ ' : '') + e.title)}`));
    const desc = [e.forecast && `Prognose: ${e.forecast}`, e.previous && `Zuvor: ${e.previous}`, e.note].filter(Boolean).join('\n');
    if (desc) lines.push(fold(`DESCRIPTION:${icsEscape(desc)}`));
    lines.push(`CATEGORIES:${e.kind === 'earnings' ? 'Quartalszahlen' : 'Makro'}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

module.exports = { germanTitle, fromTradingView, fromForexFactory, fromEodhd, earningsEntry, upcoming, nextImportant, toIcs, localDay, localTime, REGION_NAME, TOP_MACRO, TOP_DEFAULT, rankEvents, byLevel };
