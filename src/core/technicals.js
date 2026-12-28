'use strict';
/**
 * Price bars and the usual indicators, computed locally: moving averages, RSI, MACD, ATR,
 * Bollinger bands, trend on the daily and the weekly chart, supports and resistances.
 * A bar is { t: ms, o, h, l, c, v }.
 */
const ok = Number.isFinite;
const DAY = 864e5;

/** Raw bars of the past in today's shares: prices divided by later splits, volume multiplied unless it already is. */
function adjustBars(bars, splits = [], { volume = true } = {}) {
  const list = splits.filter(([, f]) => f > 0 && f !== 1).map(([day, f]) => [Date.parse(day + 'T00:00:00Z'), f]).sort((a, b) => b[0] - a[0]);
  if (!list.length) return bars;
  return bars.map((b) => {
    let f = 1;
    for (const [t, x] of list) if (b.t < t) f *= x;
    return f === 1 ? b : { ...b, o: b.o / f, h: b.h / f, l: b.l / f, c: b.c / f, v: volume && ok(b.v) ? b.v * f : b.v };
  });
}

function sma(v, n) {
  const out = new Array(v.length).fill(undefined);
  let sum = 0;
  for (let i = 0; i < v.length; i++) { sum += v[i]; if (i >= n) sum -= v[i - n]; if (i >= n - 1) out[i] = sum / n; }
  return out;
}
function ema(v, n) {
  const out = new Array(v.length).fill(undefined);
  if (v.length < n) return out;
  const k = 2 / (n + 1);
  let e = v.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  for (let i = n; i < v.length; i++) { e = v[i] * k + e * (1 - k); out[i] = e; }
  return out;
}
/** Wilder's RSI. */
function rsi(v, n = 14) {
  const out = new Array(v.length).fill(undefined);
  if (v.length <= n) return out;
  let up = 0, down = 0;
  for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d > 0) up += d; else down -= d; }
  up /= n; down /= n;
  out[n] = down === 0 ? 100 : 100 - 100 / (1 + up / down);
  for (let i = n + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    up = (up * (n - 1) + Math.max(0, d)) / n; down = (down * (n - 1) + Math.max(0, -d)) / n;
    out[i] = down === 0 ? 100 : 100 - 100 / (1 + up / down);
  }
  return out;
}
function macd(v, fast = 12, slow = 26, signal = 9) {
  const a = ema(v, fast), b = ema(v, slow);
  const line = v.map((_, i) => (ok(a[i]) && ok(b[i]) ? a[i] - b[i] : undefined));
  const start = line.findIndex(ok);
  const sig = new Array(v.length).fill(undefined);
  if (start >= 0) ema(line.slice(start), signal).forEach((x, i) => { sig[start + i] = x; });
  return { line, signal: sig, hist: line.map((x, i) => (ok(x) && ok(sig[i]) ? x - sig[i] : undefined)) };
}
/** Average true range (Wilder). */
function atr(bars, n = 14) {
  const out = new Array(bars.length).fill(undefined);
  if (bars.length <= n) return out;
  const tr = bars.map((b, i) => (i ? Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c)) : b.h - b.l));
  let a = tr.slice(1, n + 1).reduce((x, y) => x + y, 0) / n;
  out[n] = a;
  for (let i = n + 1; i < bars.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
  return out;
}
function bollinger(v, n = 20, k = 2) {
  const mid = sma(v, n);
  const up = [], low = [];
  for (let i = 0; i < v.length; i++) {
    if (!ok(mid[i])) { up.push(undefined); low.push(undefined); continue; }
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (v[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / n);
    up.push(mid[i] + k * sd); low.push(mid[i] - k * sd);
  }
  return { mid, up, low };
}

/** Bars of longer periods: 'week' (Monday to Friday) or 'month'. */
function group(bars, by = 'week') {
  const key = by === 'month' ? (t) => new Date(t).toISOString().slice(0, 7) : (t) => { const d = new Date(t); const wd = (d.getUTCDay() + 6) % 7; return new Date(t - wd * DAY).toISOString().slice(0, 10); };
  const out = [];
  let k = '';
  for (const b of bars) {
    const x = key(b.t);
    if (x !== k) { out.push({ ...b }); k = x; } else {
      const l = out[out.length - 1];
      l.h = Math.max(l.h, b.h); l.l = Math.min(l.l, b.l); l.c = b.c; l.t = b.t; if (ok(b.v)) l.v = (l.v || 0) + b.v;
    }
  }
  return out;
}

/** Turning points: highest highs and lowest lows within `w` bars on both sides. */
function pivots(bars, w = 5) {
  const highs = [], lows = [];
  for (let i = w; i < bars.length - w; i++) {
    let hi = true, lo = true;
    for (let j = i - w; j <= i + w; j++) { if (bars[j].h > bars[i].h) hi = false; if (bars[j].l < bars[i].l) lo = false; }
    if (hi) highs.push({ t: bars[i].t, p: bars[i].h });
    if (lo) lows.push({ t: bars[i].t, p: bars[i].l });
  }
  return { highs, lows };
}

/** Price zones the market turned at several times; newer and more frequent turns count more. */
function levels(bars, { max = 3 } = {}) {
  const recent = bars.slice(-300);
  if (recent.length < 60) return { support: [], resistance: [] };
  const price = recent[recent.length - 1].c;
  const a = atr(recent).at(-1) || price * 0.02;
  const { highs, lows } = pivots(recent);
  const all = [...highs, ...lows].sort((x, y) => x.p - y.p);
  const zones = [];
  for (const x of all) {
    const z = zones[zones.length - 1];
    if (z && x.p - z.sum / z.n <= a * 0.9) { z.sum += x.p; z.n++; z.last = Math.max(z.last, x.t); } else zones.push({ sum: x.p, n: 1, last: x.t });
  }
  const end = recent[recent.length - 1].t;
  const rated = zones.map((z) => ({ price: z.sum / z.n, touches: z.n, last: z.last, score: z.n + Math.max(0, 1 - (end - z.last) / (250 * DAY)) }));
  const pick = (list, near) => list.sort((x, y) => y.score - x.score).slice(0, max * 2).sort(near).slice(0, max).map((z) => ({ price: z.price, touches: z.touches, last: new Date(z.last).toISOString().slice(0, 10), distance: (z.price / price - 1) * 100, atr: Math.abs(z.price - price) / a }));
  return {
    support: pick(rated.filter((z) => z.price < price - a * 0.25), (x, y) => y.price - x.price),
    resistance: pick(rated.filter((z) => z.price > price + a * 0.25), (x, y) => x.price - y.price),
  };
}

const slope = (s, n) => { const e = s.length - 1, b = s[e - n]; return ok(s[e]) && ok(b) && b !== 0 ? (s[e] / b - 1) * 100 : undefined; };

/** One time frame: averages, momentum and a plain verdict. */
function frame(bars, { fast, mid, slow, look }) {
  if (bars.length < mid + 5) return null;
  const c = bars.map((b) => b.c), i = c.length - 1, p = c[i];
  const f = ema(c, fast), m = sma(c, mid), s = slow ? sma(c, slow) : [];
  const r = rsi(c), h = macd(c).hist;
  const points = [];
  if (ok(m[i])) points.push(p > m[i] ? 1 : -1);
  if (ok(s[i])) points.push(p > s[i] ? 1 : -1);
  const g = slope(slow && ok(s[i]) ? s : m, look);
  if (ok(g)) points.push(g > 0.3 ? 1 : g < -0.3 ? -1 : 0);
  if (ok(s[i]) && ok(m[i])) points.push(m[i] > s[i] ? 1 : -1);
  const sum = points.reduce((a, b) => a + b, 0), max = points.length || 1;
  const trend = sum / max >= 0.5 ? 'auf' : sum / max <= -0.5 ? 'ab' : 'seitwärts';
  return { trend, price: p, fast: f[i], mid: m[i], slow: s[i], slopePct: g, rsi: r[i], macd: h[i], macdUp: ok(h[i]) && ok(h[i - 1]) ? h[i] > h[i - 1] : undefined };
}

/**
 * Technical picture of a stock from daily bars.
 * @returns {null | {day, week, atr, atrPct, change5, change20, high52, low52, fromHigh, fromLow, cross, volume, levels, text}}
 */
function picture(bars) {
  const b = (bars || []).filter((x) => ok(x.c) && x.c > 0);
  if (b.length < 60) return null;
  const i = b.length - 1, p = b[i].c;
  const c = b.map((x) => x.c);
  const day = frame(b, { fast: 20, mid: 50, slow: 200, look: 20 });
  const week = frame(group(b, 'week'), { fast: 10, mid: 40, look: 8 });
  const a = atr(b)[i];
  const year = b.filter((x) => x.t > b[i].t - 366 * DAY);
  const high52 = Math.max(...year.map((x) => x.h)), low52 = Math.min(...year.map((x) => x.l));
  const s50 = sma(c, 50), s200 = sma(c, 200);
  let cross = null;
  for (let k = i; k > Math.max(200, i - 130); k--) {
    if (!ok(s200[k - 1])) break;
    if (s50[k] > s200[k] && s50[k - 1] <= s200[k - 1]) { cross = { type: 'golden', day: new Date(b[k].t).toISOString().slice(0, 10) }; break; }
    if (s50[k] < s200[k] && s50[k - 1] >= s200[k - 1]) { cross = { type: 'death', day: new Date(b[k].t).toISOString().slice(0, 10) }; break; }
  }
  const vols = b.slice(-21, -1).map((x) => x.v).filter((v) => v > 0);
  const avg = vols.length ? vols.reduce((x, y) => x + y, 0) / vols.length : 0;
  const out = {
    asOf: new Date(b[i].t).toISOString().slice(0, 10), price: p, day, week, atr: a, atrPct: ok(a) ? (a / p) * 100 : undefined,
    change5: i >= 5 ? (p / c[i - 5] - 1) * 100 : undefined, change20: i >= 20 ? (p / c[i - 20] - 1) * 100 : undefined, change250: i >= 250 ? (p / c[i - 250] - 1) * 100 : undefined,
    high52, low52, fromHigh: (p / high52 - 1) * 100, fromLow: (p / low52 - 1) * 100,
    cross, volume: avg > 0 && b[i].v > 0 ? b[i].v / avg : undefined, levels: levels(b),
  };
  out.text = sentences(out);
  return out;
}

const n = (x, d = 1) => (ok(x) ? x.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d }).replace('-', '−') : '–');
const day = (d) => d.split('-').reverse().join('.');

function sentences(t) {
  const out = [];
  const name = { auf: 'aufwärts', ab: 'abwärts', 'seitwärts': 'seitwärts' };
  if (t.day) out.push(`Tageschart: Trend ${name[t.day.trend]}${ok(t.day.slow) ? `, Kurs ${t.price >= t.day.slow ? 'über' : 'unter'} der 200-Tage-Linie (${n(t.day.slow, 2)})` : ''}, ${t.price >= t.day.mid ? 'über' : 'unter'} der 50-Tage-Linie (${n(t.day.mid, 2)}).`);
  if (t.week) out.push(`Wochenchart: Trend ${name[t.week.trend]}, Kurs ${t.price >= t.week.mid ? 'über' : 'unter'} dem 40-Wochen-Durchschnitt (${n(t.week.mid, 2)}).`);
  if (ok(t.day?.rsi)) out.push(`RSI ${n(t.day.rsi, 0)}${t.day.rsi >= 70 ? ' (überkauft)' : t.day.rsi <= 30 ? ' (überverkauft)' : ''}, MACD ${t.day.macd >= 0 ? 'positiv' : 'negativ'} und ${t.day.macdUp ? 'steigend' : 'fallend'}.`);
  if (t.cross) out.push(`${t.cross.type === 'golden' ? 'Golden Cross' : 'Death Cross'} am ${day(t.cross.day)}.`);
  out.push(`${n(Math.abs(t.fromHigh))} % unter dem 52-Wochen-Hoch, ${n(t.fromLow)} % über dem Tief. Übliche Tagesspanne (ATR) ${n(t.atrPct)} %.`);
  const s = t.levels.support[0], r = t.levels.resistance[0];
  if (s || r) out.push(`${s ? `Nächste Unterstützung bei ${n(s.price, 2)} (${n(s.distance)} %)` : ''}${s && r ? ', ' : ''}${r ? `${s ? 'n' : 'N'}ächster Widerstand bei ${n(r.price, 2)} (+${n(r.distance)} %)` : ''}.`);
  return out;
}

module.exports = { adjustBars, sma, ema, rsi, macd, atr, bollinger, group, pivots, levels, picture };
