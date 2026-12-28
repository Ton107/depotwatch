'use strict';
/**
 * Earnings dates and figures, normalized from TradingView (screener columns) or Yahoo
 * (quoteSummary calendarEvents + earnings). Records are kept per Yahoo symbol.
 *
 * record = { next, last (ms), epsEst, revEst (next quarter), epsActual, epsEstLast,
 *            epsSurprisePct, revActual, revEstLast, revSurprisePct, currency, source, at }
 */
const { localDay } = require('./calendar');

// first call: dates only (known to work); second call: figures, probed column by column
const TV_DATES = ['earnings_release_next_date', 'earnings_release_date'];
const TV_FIGURES = [
  'earnings_per_share_forecast_next_fq', 'revenue_forecast_next_fq',
  'earnings_per_share_fq', 'earnings_per_share_forecast_fq', 'eps_surprise_percent_fq',
  'revenue_fq', 'revenue_forecast_fq', 'revenue_surprise_percent_fq',
  'fundamental_currency_code',
];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const tsMs = (v) => { const n = num(v); return n && n > 0 ? (n < 1e11 ? n * 1000 : n) : undefined; };
const surprise = (actual, est) => (Number.isFinite(actual) && Number.isFinite(est) && est !== 0 ? ((actual - est) / Math.abs(est)) * 100 : undefined);

/** @param {object} v  column -> value for one ticker */
function fromTradingView(v) {
  if (!v) return null;
  const r = {
    next: tsMs(v.earnings_release_next_date),
    last: tsMs(v.earnings_release_date),
    epsEst: num(v.earnings_per_share_forecast_next_fq),
    revEst: num(v.revenue_forecast_next_fq),
    epsActual: num(v.earnings_per_share_fq),
    epsEstLast: num(v.earnings_per_share_forecast_fq),
    revActual: num(v.revenue_fq),
    revEstLast: num(v.revenue_forecast_fq),
    currency: typeof v.fundamental_currency_code === 'string' ? v.fundamental_currency_code : undefined,
    source: 'TradingView',
  };
  r.epsSurprisePct = num(v.eps_surprise_percent_fq) ?? surprise(r.epsActual, r.epsEstLast);
  r.revSurprisePct = num(v.revenue_surprise_percent_fq) ?? surprise(r.revActual, r.revEstLast);
  return r;
}

/** @param {object} res  quoteSummary.result[0] with calendarEvents and earnings modules */
function fromYahoo(res, now = Date.now()) {
  if (!res) return null;
  const raw = (x) => (x && typeof x === 'object' ? num(x.raw) : num(x));
  const ce = res.calendarEvents?.earnings || {};
  const dates = (ce.earningsDate || []).map((d) => tsMs(raw(d))).filter(Boolean).sort((a, b) => a - b);
  const q = res.earnings?.earningsChart?.quarterly || [];
  const lastQ = q[q.length - 1];
  const fin = res.earnings?.financialsChart?.quarterly || [];
  const lastF = fin[fin.length - 1];
  const r = {
    next: dates.find((d) => d >= now - 864e5) || undefined,
    last: tsMs(raw(ce.earningsCallDate?.[0])) && tsMs(raw(ce.earningsCallDate?.[0])) < now ? tsMs(raw(ce.earningsCallDate[0])) : undefined,
    epsEst: raw(ce.earningsAverage),
    revEst: raw(ce.revenueAverage),
    epsActual: raw(lastQ?.actual),
    epsEstLast: raw(lastQ?.estimate),
    revActual: raw(lastF?.revenue),
    currency: res.earnings?.financialCurrency || undefined,
    source: 'Yahoo',
  };
  r.epsSurprisePct = surprise(r.epsActual, r.epsEstLast);
  return r;
}

/** Newer values win; values that the new source does not have are kept. */
/** EODHD's calendar: all known report days of a company, oldest first (services/eodhd.js). */
function fromEodhd(list, now = Date.now()) {
  const rows = (list || []).map((x) => ({ ...x, at: Date.parse(`${x.day}T${/Börsenstart/.test(x.when) ? '12' : '20'}:00:00Z`) })).filter((x) => Number.isFinite(x.at));
  const next = rows.find((x) => x.at >= now - 12 * 3600e3 && !Number.isFinite(x.actual)), done = rows.filter((x) => x.at < now && Number.isFinite(x.actual)), last = done[done.length - 1];
  if (!next && !last) return null;
  const r = { next: next?.at, last: last?.at, epsEst: num(next?.estimate), epsActual: num(last?.actual), epsEstLast: num(last?.estimate), currency: last?.currency || next?.currency || undefined, source: 'EODHD', past: done.slice(-12).map((x) => x.at) };
  r.epsSurprisePct = surprise(r.epsActual, r.epsEstLast);
  return r;
}

function merge(old, fresh, now = Date.now()) {
  if (!fresh) return old || null;
  const out = { ...(old || {}) };
  for (const [k, v] of Object.entries(fresh)) if (v !== undefined && v !== null) out[k] = v;
  // a "next" date in the past is the "last" one now
  if (out.next && out.next < now - 2 * 864e5) {
    if (!out.last || out.next > out.last) out.last = out.next;
    out.next = undefined;
  }
  // remember past release dates (newest first) so the charts can tell earnings days later on
  const past = new Set([...(old?.past || []), ...(fresh.past || [])]);
  if (out.last) past.add(out.last);
  out.past = [...past].filter((t) => Number.isFinite(t) && t <= now).sort((a, b) => b - a).slice(0, 16);
  out.at = now;
  return out;
}

/**
 * An earnings review is due when results came out within the last `days` days and the
 * journal has no earnings review for this position since then.
 */
function reviewDue(record, entries, { now = Date.now(), days = 30 } = {}) {
  const last = record?.last;
  if (!last || last > now || last < now - days * 864e5) return false;
  const since = localDay(last);
  return !entries.some((j) => (j.template === 'earnings' || j.kind === 'review') && j.date.slice(0, 10) >= since);
}

/** Calendar entry for an upcoming earnings date. */
function earningsEvent({ key, symbol, name, ms, record, watch = false, manual = false }) {
  return {
    id: `earn-${symbol || key}-${localDay(ms)}`, kind: 'earnings', key, symbol, watch, manual,
    ts: ms, day: localDay(ms), time: '', title: `Quartalszahlen ${name}`, region: 'Unternehmen', importance: watch ? 1 : 2,
    forecast: '', previous: '', actual: '', note: '',
    epsEst: record?.epsEst, revEst: record?.revEst, currency: record?.currency,
  };
}

module.exports = { TV_DATES, TV_FIGURES, fromTradingView, fromYahoo, fromEodhd, merge, reviewDue, earningsEvent, surprise };
