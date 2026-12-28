import { $$, nb } from './dom.js';
import { money, pct, price, isNum } from './format.js';
import { tickCandles } from './pricechart.js';
import { tickCharts } from './chartcard.js';
import { rText } from './trade.js';

/**
 * Live prices between two states: the numbers on screen carry `data-live`, e.g. "p:<key>:value",
 * "w:<id>:price" or "t:day", and change in place. A short tint shows the direction.
 */
const FMT = {
  value: (v, s) => money(v, s.base), dayPct: (v) => pct(v), dayAbs: (v, s) => money(v, s.base, { sign: true }), unreal: (v, s) => money(v, s.base, { sign: true }), unrealPct: (v) => pct(v),
  price: (v, s, el) => price(v, el.dataset.cur || s.base), priceLocal: (v, s, el) => price(v, el.dataset.cur || s.base), weight: (v) => pct(v, { sign: false, decimals: 1 }),
  r: (v) => rText(v), pct: (v) => pct(v), toEntry: (v) => pct(v, { decimals: 1 }),
};
/** Which numbers are green or red; amounts under a percentage stay grey. */
const SIGNED = new Set(['dayPct', 'unrealPct', 'r']);
const TOTAL = {
  value0: (t, s) => money(t.value, s.base, { decimals: 0 }), value: (t, s) => money(t.value, s.base), day: (t, s) => `${pct(t.dayPct)} · ${money(t.dayAbs, s.base, { sign: true, decimals: 0 })} heute`,
  dayPct: (t) => pct(t.dayPct), dayAbs: (t, s) => money(t.dayAbs, s.base, { sign: true }), unreal: (t, s) => money(t.unreal, s.base, { sign: true }), unrealPct: (t) => pct(t.unrealPct),
};

/** Takes the new numbers into the state, so the next redraw starts from them. */
export function stateLive(s, patch) {
  for (const p of s.positions) { const r = patch.rows[p.key]; if (r) Object.assign(p, r); }
  for (const w of s.watchlist) { const r = patch.watch[w.id]; if (r) Object.assign(w, r); }
  for (const t of s.trades?.list || []) { const r = patch.trades?.[t.id]; if (r && t.now) { const { place, ...rest } = r; Object.assign(t.now, rest); } }
  Object.assign(s.totals, patch.totals);
}

function put(el, raw, up, value) {
  const text = nb(raw);
  if (el.textContent === text) return;
  el.textContent = text;
  if (up !== null) { el.classList.toggle('up', up > 0); el.classList.toggle('down', up < 0); }
  const old = Number(el.dataset.v);
  el.dataset.v = String(value);
  if (!Number.isFinite(old) || old === value) return;
  el.classList.remove('tick-up', 'tick-down');
  void el.offsetWidth; // restart the animation
  el.classList.add(value > old ? 'tick-up' : 'tick-down');
}

export function applyLive(s, patch) {
  if (document.hidden) return;
  for (const el of $$('[data-live]')) {
    const [kind, a, b] = split(el.dataset.live);
    if (kind === 't') {
      const f = TOTAL[a]; if (!f) continue;
      const v = a.startsWith('value') ? patch.totals.value : a === 'day' ? patch.totals.dayAbs : patch.totals[a];
      put(el, f(patch.totals, s), a === 'day' || SIGNED.has(a) ? v : null, v);
      continue;
    }
    const row = kind === 'p' ? patch.rows[a] : kind === 'r' ? patch.trades?.[a] : patch.watch[a];
    if (b === 'place') { if (isNum(row?.place)) el.style.left = `${(row.place * 100).toFixed(2)}%`; continue; }
    if (!row || !isNum(row[b]) || !FMT[b]) continue;
    put(el, FMT[b](row[b], s, el), SIGNED.has(b) ? (b === 'r' && Math.abs(row.r) < 0.05 ? 0 : row[b]) : null, row[b]);
  }
  const prices = {};
  for (const p of s.positions) if (p.symbol && patch.rows[p.key]) prices[p.symbol] = patch.rows[p.key].priceLocal;
  for (const w of s.watchlist) if (w.symbol && patch.watch[w.id]) prices[w.symbol] = patch.watch[w.id].price;
  tickCandles(prices);
  tickCharts(patch, s);
}
/** "p:US67066G1040:value" and "w:id:price"; keys can contain a colon themselves. */
function split(x) { const i = x.indexOf(':'), j = x.lastIndexOf(':'); return i === j ? [x.slice(0, i), x.slice(i + 1)] : [x.slice(0, i), x.slice(i + 1, j), x.slice(j + 1)]; }
