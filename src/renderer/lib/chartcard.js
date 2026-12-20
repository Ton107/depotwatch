import { h } from './dom.js';
import { lineChart } from './chart.js';
import { money, pct, price, cls } from './format.js';
import { api } from './api.js';
import { seg } from './ui.js';

const prefs = new Map();   // key -> { range, mode }
const cache = new Map();   // key|range -> { at, data }

const RANGES = [['1D', '1T'], ['1W', '1W'], ['1M', '1M'], ['3M', '3M'], ['YTD', 'YTD'], ['1Y', '1J'], ['3Y', '3J'], ['MAX', 'Max']];

async function load(key, range) {
  const k = key + '|' + range;
  const c = cache.get(k);
  const ttl = range === '1D' ? 60e3 : range === '1W' ? 5 * 60e3 : 15 * 60e3;
  if (c && Date.now() - c.at < ttl) return c.data;
  const data = await api.chart({ key, range });
  cache.set(k, { at: Date.now(), data });
  return data;
}

const cards = new Map();   // key -> { el, refresh, at }

export function invalidateCharts() { cache.clear(); for (const c of cards.values()) c.at = 0; }

/**
 * @param {{key:string, title:string, base:string, benchName?:string, compact?:boolean}} o
 */
export function chartCard(o) {
  // keep the same element across re-renders so the chart does not flicker
  const existing = cards.get(o.key);
  if (existing) {
    if (Date.now() - existing.at > 60e3) { existing.at = Date.now(); existing.refresh(); }
    return existing.el;
  }
  const p = prefs.get(o.key) || { range: '1D', mode: 'value' };
  prefs.set(o.key, p);
  const box = h('div', { class: o.compact ? 'sm' : '' });
  const chart = lineChart(box);
  const change = h('span', { class: 'chg' });
  const sub = h('span', { class: 'mute small' });
  const legend = h('div', { class: 'legend' });
  const note = h('p', { class: 'mute small', style: { margin: '8px 0 0' } });
  const segWrap = h('div');
  const modeWrap = h('div');

  const isHistory = () => !['1D', '1W'].includes(p.range);

  function controls() {
    segWrap.replaceChildren(seg(RANGES, p.range, (r) => { p.range = r; controls(); refresh(); }, 'Zeitraum'));
    modeWrap.replaceChildren(o.key === 'portfolio' && isHistory()
      ? seg([['value', 'Wert'], ['return', 'Rendite']], p.mode, (m) => { p.mode = m; controls(); refresh(); }, 'Darstellung')
      : '');
  }

  async function refresh() {
    chart.loading();
    change.textContent = '';
    sub.textContent = '';
    legend.replaceChildren();
    note.textContent = '';
    let d;
    try { d = await load(o.key, p.range); } catch (e) { chart.loading('Chart konnte nicht geladen werden: ' + (e.message || e)); return; }
    const pts = d.points || [];
    if (pts.length < 2) { chart.set({ series: [], empty: o.key === 'portfolio' ? 'Noch keine Kursdaten. Sie erscheinen nach dem ersten Abruf.' : 'Keine Kursdaten für diesen Zeitraum.' }); return; }
    const cur = d.currency || o.base;
    const xFmt = (t) => p.range === '1D' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      : new Date(t).toLocaleDateString('de-DE', ['3Y', 'MAX'].includes(p.range) ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
    const when = (t) => p.range === '1D' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      : p.range === '1W' ? new Date(t).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
        : new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

    if (d.kind === 'history' && p.mode === 'return') {
      const last = pts[pts.length - 1];
      change.textContent = pct(last.r);
      change.className = 'chg ' + cls(last.r);
      const hasB = pts.some((x) => Number.isFinite(x.b));
      if (hasB) {
        const lb = [...pts].reverse().find((x) => Number.isFinite(x.b));
        sub.textContent = `${d.benchName}: ${pct(lb.b)}`;
      }
      legend.replaceChildren(
        h('span', null, h('i', { style: { background: last.r >= 0 ? 'var(--up)' : 'var(--down)' } }), 'Dein Depot (zeitgewichtet)'),
        hasB ? h('span', null, h('i', { style: { background: 'var(--accent)' } }), d.benchName) : null);
      chart.set({
        series: [
          { points: pts.map((x) => ({ t: x.t, v: x.r })), color: last.r >= 0 ? 'var(--up)' : 'var(--down)', area: true },
          ...(hasB ? [{ points: pts.map((x) => ({ t: x.t, v: x.b })), color: 'var(--accent)', width: 1.6, dash: '5 4' }] : []),
        ],
        baseline: 0,
        yFmt: (v) => pct(v, { decimals: v && Math.abs(v) < 10 ? 1 : 0 }),
        xFmt,
        tip: (i, x) => [when(x.t), `Depot ${pct(pts[i].r)}`, ...(Number.isFinite(pts[i].b) ? [`${d.benchName} ${pct(pts[i].b)}`] : [])],
      });
      note.textContent = d.note || '';
    } else {
      const first = d.baseline ?? pts[0].v;
      const last = pts[pts.length - 1].v;
      const isHist = d.kind === 'history';
      // in the history, new money is not a gain: subtract what was paid in and use the time-weighted return
      const gainAt = (i) => (isHist ? pts[i].v - first - (pts[i].n || 0) : pts[i].v - first);
      // percent on the money actually at work (Modified Dietz): start value plus each deposit,
      // weighted by how long it was invested. Same sign as the gain in euro.
      const relAt = (i) => {
        if (!isHist) return first ? (pts[i].v / first - 1) * 100 : 0;
        const T = pts[i].t - pts[0].t;
        let capital = first;
        for (let j = 1; j <= i; j++) {
          const f = (pts[j].n || 0) - (pts[j - 1].n || 0);
          if (f) capital += f * (T > 0 ? (pts[i].t - pts[j].t) / T : 0);
        }
        return capital > 0 ? (gainAt(i) / capital) * 100 : 0;
      };
      const diff = gainAt(pts.length - 1);
      const rel = relAt(pts.length - 1);
      const isPrice = d.kind === 'price';
      change.textContent = isPrice ? `${pct(rel)}` : `${money(diff, cur, { sign: true })} · ${pct(rel)}`;
      change.className = 'chg ' + cls(diff);
      sub.textContent = isPrice ? `Kurs ${price(last, cur)}` : `Wert ${money(last, cur)}`;
      const color = diff >= 0 ? 'var(--up)' : 'var(--down)';
      const series = [{ points: pts.map((x) => ({ t: x.t, v: x.v })), color, area: true }];
      if (d.kind === 'history') {
        series.push({ points: pts.map((x) => ({ t: x.t, v: x.inv })), color: 'var(--mute)', width: 1.4, dash: '3 4' });
        legend.replaceChildren(h('span', null, h('i', { style: { background: color } }), 'Depotwert'), h('span', null, h('i', { style: { background: 'var(--mute)' } }), 'Einstand'));
      }
      chart.set({
        series,
        baseline: d.kind === 'history' ? undefined : first,
        markers: d.markers || [],
        yFmt: (v) => isPrice ? price(v, cur) : money(v, cur, { decimals: 0 }),
        xFmt,
        tip: (i, x) => [when(x.t), isPrice ? price(x.v, cur) : money(x.v, cur),
          isHist ? `Gewinn ${money(gainAt(i), cur, { sign: true })} · ${pct(relAt(i))} aufs eingesetzte Geld` : `${pct(relAt(i))} im Zeitraum`,
          ...(isHist && pts[i].n >= 1 ? [`neu investiert ${money(pts[i].n, cur)}`] : isHist && pts[i].n <= -1 ? [`mehr verkauft als gekauft ${money(-pts[i].n, cur)}`] : []),
          ...(isHist && Number.isFinite(pts[i].inv) ? [`Einstand ${money(pts[i].inv, cur)}`] : [])],
      });
      note.textContent = [isHist ? 'Gewinn ohne neu investiertes Geld, Prozent bezogen auf das eingesetzte Geld. Die zeitgewichtete Rendite steht unter „Rendite“.' : d.note, d.unpriced?.length ? `Ohne Kursdaten, zum Einstand bewertet: ${d.unpriced.join(', ')}.` : ''].filter(Boolean).join(' ');
    }
  }

  controls();
  refresh();
  const el = h('section', { class: 'card' },
    h('header', null,
      h('div', { class: 'chart-head' }, h('h2', null, o.title), change, sub),
      h('div', { class: 'grow' }), modeWrap, segWrap),
    box, h('div', { class: 'split', style: { marginTop: '8px' } }, legend), note);
  cards.set(o.key, { el, refresh, at: Date.now() });
  if (cards.size > 12) cards.delete(cards.keys().next().value);
  return el;
}
