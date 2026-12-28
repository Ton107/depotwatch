'use strict';
/**
 * Valuation: multiples now and over the last years, the growth a price already contains
 * (reverse DCF), scenarios with editable assumptions and price ranges from several methods.
 *
 * Every past month uses only figures that were published by then. Prices are in the currency of
 * the listing, accounts in the reporting currency; `fx(day)` gives units of the reporting
 * currency per unit of the listing currency.
 */
const { median, cagr, gap, fmtNum, fmtBig } = require('./company');

const ok = Number.isFinite;
const YEARS = 10;
const MIN_MONTHS = 24;
const MAX_PE = 150;

const quantile = (sorted, q) => {
  if (!sorted.length) return undefined;
  const k = (sorted.length - 1) * q, a = Math.floor(k), b = Math.ceil(k);
  return sorted[a] + (sorted[b] - sorted[a]) * (k - a);
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v, d = 1) => (ok(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

/** What is measured, how it reads and whether a high value means expensive (yields: cheap). */
const METRICS = {
  pe: { label: 'KGV', unit: 'x', dec: 1, high: 'teuer' },
  evs: { label: 'EV/Umsatz', unit: 'x', dec: 1, high: 'teuer' },
  evebitda: { label: 'EV/EBITDA', unit: 'x', dec: 1, high: 'teuer' },
  pb: { label: 'KBV', unit: 'x', dec: 1, high: 'teuer' },
  fcfy: { label: 'FCF-Rendite', unit: '%', dec: 1, high: 'günstig' },
};

/** Last close of every month, oldest first, plus the newest close. */
function monthEnds(prices, from) {
  const out = [];
  for (let i = 0; i < prices.length; i++) {
    const [day] = prices[i];
    if (day < from) continue;
    const next = prices[i + 1]?.[0];
    if (!next || next.slice(0, 7) !== day.slice(0, 7)) out.push(prices[i]);
  }
  return out;
}

/** The multiples of one day from a price (reporting currency) and the twelve months known by then. */
function multiples(px, r, unit = 1) {
  if (!ok(px) || px <= 0 || !r || !ok(r.shares) || r.shares <= 0) return null;
  const shares = r.shares * unit;
  const cap = px * shares;
  const ev = cap + (ok(r.debt) && ok(r.cash) ? r.debt - r.cash : 0);
  const pos = (v, max = Infinity) => (ok(v) && v > 0 && v <= max ? v : undefined);
  return {
    cap, ev,
    peRep: r.netIncome > 0 ? pos(cap / r.netIncome, MAX_PE) : undefined,
    peAdj: unit === 1 && r.epsAdj > 0 ? pos(px / r.epsAdj, MAX_PE) : undefined,
    evs: r.revenue > 0 ? pos(ev / r.revenue) : undefined,
    evebitda: r.ebitda > 0 ? pos(ev / r.ebitda, MAX_PE) : undefined,
    pb: r.equity > 0 ? pos(cap / r.equity) : undefined,
    fcfy: ok(r.fcf) ? (r.fcf / cap) * 100 : undefined,
    dividend: ok(r.dividends) ? (r.dividends / cap) * 100 : undefined,
  };
}

/** Median, middle half and where today stands: `rank` = share of months in which the stock was cheaper. */
function spread(points, key, now) {
  const all = points.map((p) => p[key]).filter(ok);
  if (all.length < MIN_MONTHS) return null;
  const s = [...all].sort((a, b) => a - b);
  const out = { n: all.length, min: s[0], q25: quantile(s, 0.25), median: quantile(s, 0.5), q75: quantile(s, 0.75), max: s[s.length - 1], now };
  if (ok(now)) {
    const below = all.filter((v) => v < now).length / all.length;
    out.rank = Math.round((METRICS[key]?.high === 'günstig' ? 1 - below : below) * 100);
  }
  return out;
}

/** Analysts' estimates for the next twelve months, blended from the running and the next business year. */
function nextTwelve(estimates, today) {
  const y = (estimates || []).filter((t) => t.kind === 'y' && t.end).sort((a, b) => a.end.localeCompare(b.end));
  const a = y.find((t) => gap(t.end, today) > 0) || y[0], b = a && y.find((t) => t.end > a.end);
  if (!a) return null;
  const w = clamp(gap(a.end, today) / 365, 0, 1);
  const mix = (k) => (ok(a[k]) ? (ok(b?.[k]) ? a[k] * w + b[k] * (1 - w) : a[k]) : b?.[k]);
  return { eps: mix('eps'), revenue: mix('revenue'), first: a, second: b || null };
}

/**
 * @param {object} p
 *   d dossier, a analyse(d), prices [[day, close]] ascending, fx (day) => rate, price current price,
 *   marketCap in the listing currency (optional), today "YYYY-MM-DD"
 */
function valuation({ d, a, prices = [], fx = () => 1, price, marketCap, today = new Date().toISOString().slice(0, 10) }) {
  const now = a?.now;
  const last = prices[prices.length - 1];
  const p0 = ok(price) && price > 0 ? price : last?.[1];
  const rate = fx(today);
  if (!now || !ok(p0) || !ok(rate)) return null;
  const px = p0 * rate;

  // one listed paper can stand for several shares or a part of one (depositary receipts, share classes)
  let unit = 1;
  if (ok(marketCap) && marketCap > 0 && ok(now.shares) && now.shares > 0) {
    const k = (marketCap * rate) / (px * now.shares);
    if (k < 0.75 || k > 1.33) unit = k;
  }

  const from = `${Number(today.slice(0, 4)) - YEARS}${today.slice(4)}`;
  const rows = [...(a.ttm || [])].filter((r) => r.known).sort((x, y) => x.known.localeCompare(y.known) || x.end.localeCompare(y.end));
  const points = [];
  let k = -1;
  for (const [day, close] of monthEnds(prices, from)) {
    while (k + 1 < rows.length && rows[k + 1].known <= day) k++;
    let row = null;
    for (let i = k; i >= 0 && i > k - 3; i--) if (!row || rows[i].end > row.end) row = rows[i];
    const r = fx(day);
    if (!row || gap(day, row.end) > 560 || !ok(r)) continue;
    const m = multiples(close * r, row, unit);
    if (m) points.push({ day, price: close, end: row.end, ...m });
  }
  const cur = multiples(px, now, unit) || {};

  // adjusted earnings where they reach back far enough, otherwise the reported ones all along
  const withPe = points.filter((x) => ok(x.peRep) || ok(x.peAdj)).length;
  const adjusted = ok(cur.peAdj) && points.filter((x) => ok(x.peAdj)).length >= Math.max(MIN_MONTHS, withPe * 0.8);
  const basis = adjusted ? 'bereinigt' : 'ausgewiesen';
  for (const x of points) x.pe = adjusted ? x.peAdj : x.peRep;
  cur.pe = adjusted ? cur.peAdj : cur.peRep;

  const hist = {};
  for (const key of Object.keys(METRICS)) {
    if (d.financial && (key === 'evs' || key === 'evebitda' || key === 'fcfy')) continue;
    const s = spread(points, key, cur[key]);
    if (s) hist[key] = s;
  }
  const months = points.length;
  const steady = (key) => hist[key] && ok(cur[key]) && hist[key].n >= months * 0.75;
  const lead = d.financial ? ['pb', 'pe'].find(steady) : ['pe', 'evs', 'evebitda', 'fcfy'].find(steady);

  // estimates count only when they are in the reporting currency per listed paper
  const ntm = nextTwelve(d.estimates, today);
  const y0 = ntm?.first;
  const own = unit === 1 ? a.years?.[0]?.epsAdj ?? a.years?.[0]?.eps : undefined;
  const fits = !ok(y0?.epsYearAgo) || !ok(own) || own <= 0 || y0.epsYearAgo <= 0 ? unit === 1 : y0.epsYearAgo / own > 0.45 && y0.epsYearAgo / own < 3;
  const peOf = (eps) => (fits && ok(eps) && eps > 0 ? px / eps : undefined);
  const forward = {
    pe: peOf(ntm?.eps) ?? (ok(d.stats?.forwardPe) && d.stats.forwardPe > 0 ? d.stats.forwardPe : undefined),
    pe0: peOf(ntm?.first?.eps), pe1: peOf(ntm?.second?.eps), end0: ntm?.first?.end || '', end1: ntm?.second?.end || '',
    evs: ok(ntm?.revenue) && ntm.revenue > 0 ? cur.ev / ntm.revenue : undefined, eps: fits ? ntm?.eps : undefined, revenue: ntm?.revenue,
  };

  const year = prices.filter(([day]) => gap(today, day) <= 366).map(([, c]) => c);
  if (year.length) year.push(p0);
  const v = {
    price: p0, rate, px, unit, basis, now: cur, forward, points: points.map((x) => ({ day: x.day, price: round(x.price, 4), pe: round(x.pe, 2), evs: round(x.evs, 2), evebitda: round(x.evebitda, 2), pb: round(x.pb, 2), fcfy: round(x.fcfy, 2) })),
    hist, lead: lead || null, months,
    high52: year.length ? Math.max(...year) : d.stats?.high52, low52: year.length ? Math.min(...year) : d.stats?.low52,
  };
  if (ok(v.high52) && v.high52 > 0) v.fromHigh = (p0 / v.high52 - 1) * 100;
  v.expected = expectations(d, a, ntm);
  return v;
}

/** Growth so far and growth expected, side by side. */
function expectations(d, a, ntm) {
  const y0 = ntm?.first, y1 = ntm?.second;
  const base = a.years?.[0]?.revenue;
  const g0 = ok(y0?.revenueGrowth) ? y0.revenueGrowth : ok(y0?.revenue) && base > 0 ? (y0.revenue / base - 1) * 100 : undefined;
  const g1 = ok(y1?.revenueGrowth) ? y1.revenueGrowth : ok(y1?.revenue) && y0?.revenue > 0 ? (y1.revenue / y0.revenue - 1) * 100 : undefined;
  const both = ok(g0) && ok(g1) ? (((1 + g0 / 100) * (1 + g1 / 100)) ** 0.5 - 1) * 100 : g0 ?? g1;
  const rev = (e) => (ok(e?.eps) && ok(e?.eps90) && e.eps90 !== 0 ? (e.eps / e.eps90 - 1) * Math.sign(e.eps90) * 100 : undefined);
  return { past: cagr(a.years || [], 'revenue', 5), g0, g1, next2: both, revision0: rev(y0), revision1: rev(y1) };
}

// ------------------------------------------------------------------ reverse DCF

const DCF = { rate: 9, terminal: 2.5, years: 10 };

/** Present value of a cash flow that grows by g for `years` years and by `terminal` after that. */
function present(cash, g, { rate = DCF.rate, terminal = DCF.terminal, years = DCF.years } = {}) {
  const r = rate / 100, t = Math.min(terminal, rate - 1) / 100, q = 1 + g / 100;
  let sum = 0, c = cash;
  for (let i = 1; i <= years; i++) { c *= q; sum += c / (1 + r) ** i; }
  return sum + (c * (1 + t)) / (r - t) / (1 + r) ** years;
}

/** The free cash flow margin the calculation starts from: the usual one, not a single good or bad year. */
function usualMargin(a) {
  const m = (a.years || []).slice(0, 5).map((y) => y.fcfMargin).filter(ok);
  if (m.length >= 3) return { value: median(m), from: `Median der letzten ${m.length} Jahre` };
  return ok(a.now?.fcfMargin) ? { value: a.now.fcfMargin, from: 'letzte zwölf Monate' } : null;
}

/**
 * Which growth of the free cash flow does the price contain?
 * @param {object} o  { margin, rate, terminal, years }, all optional
 */
function reverseDcf(v, d, a, o = {}) {
  if (!v || d.financial || !ok(v.now?.ev) || !(a.now?.revenue > 0)) return null;
  const usual = usualMargin(a);
  const margin = ok(o.margin) ? o.margin : usual?.value;
  const opt = { rate: clamp(ok(o.rate) ? o.rate : DCF.rate, 4, 20), terminal: clamp(ok(o.terminal) ? o.terminal : DCF.terminal, 0, 4), years: DCF.years };
  if (opt.terminal > opt.rate - 1.5) opt.terminal = opt.rate - 1.5;
  const out = { ...opt, margin, marginFrom: ok(o.margin) ? 'deine Annahme' : usual?.from || '', usualMargin: usual?.value };
  if (!ok(margin) || margin <= 0) return { ...out, impossible: 'Das Unternehmen erwirtschaftet keinen freien Cashflow. Trag eine Marge ein, die du langfristig für erreichbar hältst.' };
  const cash = (a.now.revenue * margin) / 100;
  const netDebt = v.now.ev - v.now.cap;
  const shares = a.now.shares * v.unit;
  const perShare = (g) => (present(cash, g, opt) - netDebt) / shares / v.rate;
  let lo = -30, hi = 80;
  if (present(cash, hi, opt) < v.now.ev) out.above = hi;
  else if (present(cash, lo, opt) > v.now.ev) out.below = lo;
  else {
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (present(cash, m, opt) < v.now.ev) lo = m; else hi = m; }
    out.growth = (lo + hi) / 2;
  }
  out.table = [0, 5, 10, 15, 20, 25, 30].map((g) => ({ growth: g, price: perShare(g) }));
  return out;
}

// ------------------------------------------------------------------ scenarios

const HORIZON = 5;
const KEYS = ['growth', 'margin', 'pe', 'shares'];

/**
 * Starting points from history and estimates; every number can be changed. Deliberately sober:
 * - growth: the next twelve months as expected by analysts, measured from today's twelve months (the
 *   growth of the running year is partly in them already), then fading towards at most 10 %
 * - margin: between today's margin and the usual one of the last years, never above the estimates
 * - multiple: high usual multiples move halfway towards 18, about the long-term average of the market
 */
function scenarioDefaults(v, d, a) {
  if (!v || !(a.now?.revenue > 0)) return null;
  const e = v.expected || {};
  const past = e.past?.value;
  const fade = clamp(ok(past) ? past : 4, 0, 10);
  const next = v.forward.revenue > 0 ? (v.forward.revenue / a.now.revenue - 1) * 100 : undefined;
  const steps = [clamp(ok(next) ? next : ok(past) ? past : 4, -20, 50)];
  let g = ok(e.g1) ? Math.min(steps[0], e.g1) : steps[0];
  while (steps.length < HORIZON) { g = (g + fade) / 2; steps.push(g); }
  const base = clamp((steps.reduce((m, x) => m * (1 + x / 100), 1) ** (1 / HORIZON) - 1) * 100, -10, 30);
  const own = (a.years || []).slice(0, 6).map((y) => (v.basis === 'bereinigt' && y.epsAdj > 0 && y.shares > 0 && y.revenue > 0 ? ((y.epsAdj * y.shares) / y.revenue) * 100 : y.netMargin)).filter(ok);
  const now = v.basis === 'bereinigt' && a.now.epsAdj > 0 && a.now.shares > 0 ? ((a.now.epsAdj * a.now.shares) / a.now.revenue) * 100 : a.now.netMargin;
  const e1 = v.forward.eps > 0 && v.forward.revenue > 0 && v.unit === 1 ? ((v.forward.eps * a.now.shares) / v.forward.revenue) * 100 : undefined;
  const usual = own.length >= 3 ? median(own) : undefined;
  let mid = ok(now) && ok(usual) ? (now + usual) / 2 : now ?? usual;
  if (e1 > 0) mid = mid > 0 ? Math.min(mid, Math.max(e1, usual ?? 0)) : e1;
  const margin = clamp(mid > 0 ? mid : Math.max(3, usual || 5), 1, 60);
  const h = v.hist.pe;
  const typical = h?.median ?? v.forward.pe ?? v.now.pe ?? 18;
  const pe = clamp(Math.min(typical, (typical + 18) / 2), 7, 28);
  const trend = [];
  for (let i = 0; i + 1 < Math.min(6, (a.years || []).length); i++) if (a.years[i].shares > 0 && a.years[i + 1].shares > 0) trend.push((a.years[i].shares / a.years[i + 1].shares - 1) * 100);
  const shares = clamp(median(trend) ?? 0, -6, 6);
  const lowMargin = Math.min(margin * 0.7, own.length ? Math.max(1, Math.min(...own)) : Infinity), highMargin = Math.max(margin * 1.15, own.length ? Math.min(Math.max(...own, e1 > 0 ? e1 : 0), margin * 1.4) : 0);
  const make = (growth, m, x) => ({ growth: round(growth), margin: round(m), pe: round(x), shares: round(shares) });
  return {
    bear: make(Math.min(base * 0.35, base - 5), lowMargin, clamp(h ? clamp(h.q25, pe * 0.6, pe * 0.8) : pe * 0.7, 6, 22)),
    base: make(base, margin, pe),
    bull: make(base * 1.35 + 2, highMargin, clamp(h ? clamp(h.median, pe * 1.12, pe * 1.3) : pe * 1.2, 9, 36)),
  };
}

const NAMES = { bear: 'Bär', base: 'Basis', bull: 'Bulle' };

/** Price in five years and the yearly return for the three sets of assumptions. */
function scenarios(v, d, a, set, { rate = DCF.rate, weights } = {}) {
  if (!v || !set || !(a.now?.revenue > 0) || !(a.now.shares > 0)) return null;
  const w = { bear: 25, base: 50, bull: 25, ...(weights || {}) };
  const total = w.bear + w.base + w.bull || 1;
  const list = ['bear', 'base', 'bull'].map((id) => {
    const s = Object.fromEntries(KEYS.map((k) => [k, Number(set[id]?.[k])]));
    const revenue = a.now.revenue * (1 + s.growth / 100) ** HORIZON;
    const income = (revenue * s.margin) / 100;
    const shares = a.now.shares * v.unit * (1 + s.shares / 100) ** HORIZON;
    const eps = income / shares;
    const price = Math.max(0, (eps * s.pe) / v.rate);
    return { id, name: NAMES[id], ...s, revenue, income, eps, price, weight: (w[id] / total) * 100, perYear: price > 0 ? ((price / v.price) ** (1 / HORIZON) - 1) * 100 : -100, total: (price / v.price - 1) * 100, today: price / (1 + rate / 100) ** HORIZON };
  });
  const expected = list.reduce((s, x) => s + (x.price * x.weight) / 100, 0);
  return { years: HORIZON, rate, list, expected, expectedPerYear: expected > 0 ? ((expected / v.price) ** (1 / HORIZON) - 1) * 100 : -100, dividend: v.now.dividend, defaults: undefined };
}

/** Cleans the assumptions the user typed. */
function cleanScenarios(set) {
  const lim = { growth: [-40, 100], margin: [-20, 80], pe: [1, 100], shares: [-15, 40] };
  const out = {};
  for (const id of ['bear', 'base', 'bull']) {
    out[id] = {};
    for (const k of KEYS) { const n = Number(set?.[id]?.[k]); if (!ok(n)) return null; out[id][k] = round(clamp(n, ...lim[k]), 2); }
  }
  return out;
}

// ------------------------------------------------------------------ price ranges

/** Price ranges from different methods, all in the currency of the listing. */
function ranges(v, d, a, sc) {
  if (!v) return [];
  const out = [];
  const add = (id, label, low, high, mid, text) => { if (ok(low) && ok(high) && high > 0 && low <= high) out.push({ id, label, low: Math.max(0, low), high, mid: ok(mid) ? mid : undefined, text }); };
  add('52w', '52 Wochen', v.low52, v.high52, undefined, 'Tiefster und höchster Kurs des letzten Jahres');
  const s = d.stats || {};
  if (ok(s.target) && s.target > 0) add('target', 'Analysten', ok(s.targetLow) ? s.targetLow : s.target, ok(s.targetHigh) ? s.targetHigh : s.target, s.target, ok(s.targetLow) ? 'Niedrigstes, mittleres und höchstes Kursziel' : 'Mittleres Kursziel');
  // a usual multiple on next year's figures is a price in twelve months, so it is discounted once
  const back = 1 + (sc?.rate ?? DCF.rate) / 100;
  const pe = v.hist.pe, eps = v.forward.eps;
  if (pe && eps > 0 && v.unit === 1) { const f = (m) => (m * eps) / v.rate / back; add('pe', 'Eigenes KGV', f(pe.q25), f(pe.q75), f(pe.median), `Übliches KGV der letzten Jahre (${fmtNum(pe.q25)} bis ${fmtNum(pe.q75)}) auf den erwarteten Gewinn der nächsten zwölf Monate, auf heute zurückgerechnet`); }
  const es = v.hist.evs, rev = v.forward.revenue, sh = a.now.shares * v.unit;
  if (es && rev > 0 && sh > 0 && !d.financial) {
    const debt = v.now.ev - v.now.cap;
    const f = (m) => (m * rev - debt) / sh / v.rate / back;
    add('evs', 'Eigenes EV/Umsatz', f(es.q25), f(es.q75), f(es.median), `Übliches Verhältnis von Unternehmenswert zu Umsatz (${fmtNum(es.q25)} bis ${fmtNum(es.q75)}) auf den erwarteten Umsatz, auf heute zurückgerechnet`);
  }
  const pb = v.hist.pb;
  if (d.financial && pb && a.now.equity > 0 && sh > 0) { const f = (m) => (m * a.now.equity) / sh / v.rate; add('pb', 'Eigenes KBV', f(pb.q25), f(pb.q75), f(pb.median), `Übliches Kurs-Buchwert-Verhältnis (${fmtNum(pb.q25)} bis ${fmtNum(pb.q75)}) auf das heutige Eigenkapital`); }
  if (sc) add('scenario', 'Deine Szenarien', sc.list[0].today, sc.list[2].today, sc.list[1].today, `Kurs in ${sc.years} Jahren, mit ${fmtNum(sc.rate, 0)} % im Jahr auf heute zurückgerechnet`);
  return out;
}

/** The valuation in a few sentences, the same for the screen, the journal and Claude. */
function sentences(v, d, a, r) {
  if (!v) return [];
  const out = [];
  const x = (n) => fmtNum(n, 1);
  const L = v.lead && v.hist[v.lead];
  if (L && ok(L.rank)) {
    const M = METRICS[v.lead];
    const name = v.lead === 'pe' ? `KGV (${v.basis})` : M.label;
    const where = L.rank >= 80 ? 'deutlich teurer als üblich' : L.rank >= 60 ? 'etwas teurer als üblich' : L.rank > 40 ? 'im üblichen Bereich' : L.rank > 20 ? 'etwas günstiger als üblich' : 'deutlich günstiger als üblich';
    out.push(`${name} ${x(L.now)}${M.unit === '%' ? ' %' : ''}, Median der letzten ${Math.round(L.n / 12)} Jahre ${x(L.median)}${M.unit === '%' ? ' %' : ''}: ${where} (in ${L.rank} % der Monate war die Aktie günstiger bewertet).`);
  } else if (ok(v.now.pe)) out.push(`KGV (${v.basis}) ${x(v.now.pe)}. Für einen Vergleich mit der eigenen Geschichte reichen die Daten nicht.`);
  if (ok(v.forward.pe)) out.push(`Auf den erwarteten Gewinn der nächsten zwölf Monate gerechnet liegt das KGV bei ${x(v.forward.pe)}.`);
  if (r && ok(r.growth)) {
    const e = v.expected;
    out.push(`Der Kurs setzt voraus, dass der freie Cashflow zehn Jahre lang um ${x(r.growth)} % im Jahr wächst (bei ${x(r.rate)} % Renditeanspruch).${e?.past ? ` Zum Vergleich: Umsatz der letzten ${e.past.years} Jahre ${e.past.value >= 0 ? '+' : '−'}${x(Math.abs(e.past.value))} % im Jahr` : ''}${ok(e?.next2) ? `${e.past ? ', ' : ' '}Analysten für die nächsten zwei Jahre ${e.next2 >= 0 ? '+' : '−'}${x(Math.abs(e.next2))} %` : ''}${e?.past || ok(e?.next2) ? '.' : ''}`);
  } else if (r?.above) out.push(`Selbst ${r.above} % Wachstum des freien Cashflows im Jahr reichen rechnerisch nicht für den heutigen Kurs. Der Markt setzt auf deutlich höhere Margen.`);
  if (ok(v.fromHigh) && v.fromHigh < -15) out.push(`Der Kurs steht ${x(Math.abs(v.fromHigh))} % unter seinem Hoch der letzten 52 Wochen.`);
  return out;
}

module.exports = { METRICS, valuation, multiples, spread, nextTwelve, reverseDcf, present, scenarioDefaults, scenarios, cleanScenarios, ranges, sentences, quantile, monthEnds, DCF, HORIZON, fmtBig };
