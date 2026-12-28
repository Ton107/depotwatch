import { h, clear } from './dom.js';
import { isNum, price as fmtPrice, pct, date } from './format.js';
import { seg, spinner } from './ui.js';
import { api } from './api.js';
import { ticks } from './finviz.js';

/**
 * Candles with moving averages, Bollinger bands, supports and resistances, volume, RSI and MACD.
 * Mouse wheel or the zoom buttons change the period, dragging moves it, arrow keys walk through the
 * candles. The last candle follows the live price.
 */
const INTERVALS = [['5m', '5 Min.'], ['1h', '1 Std.'], ['1d', '1 Tag'], ['1w', '1 Woche']];
const START = { '5m': 110, '1h': 140, '1d': 130, '1w': 130 };
const LINES = { ema20: ['EMA 20', 'var(--s2)'], sma50: ['SMA 50', 'var(--s1)'], sma200: ['SMA 200', 'var(--s3)'], ema10: ['EMA 10', 'var(--s2)'], sma40: ['SMA 40', 'var(--s3)'] };
const prefs = { interval: '1d', ma: true, bb: false, levels: true, rsi: true, macd: false, volume: true };
const cards = new Map();

const S = (svg, tag, attrs, style, text) => { const el = h('svg:' + tag, attrs); if (style) Object.assign(el.style, style); if (text !== undefined) el.textContent = text; svg.append(el); return el; };
const nf = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, notation: 'compact' });

/** Live prices for all candle charts on screen: { yahooSymbol: price }. */
export function tickCandles(prices) { for (const c of cards.values()) c.tick(prices); }

export function priceChart({ symbol, name, trades, lines }) {
  const old = cards.get(symbol);
  if (old) { old.trades = trades || old.trades; if (lines) { const was = JSON.stringify(old.lines); old.lines = lines; if (was !== JSON.stringify(lines)) old.redraw(); } if (Date.now() - old.at > 60e3) old.load(); return old.el; }

  const self = { at: 0, trades: trades || [], lines: lines || [] };
  const svg = h('svg:svg', { role: 'img', 'aria-label': `Kerzenchart ${name || symbol}`, tabindex: 0 });
  const read = h('div', { class: 'pc-read small' });
  const box = h('div', { class: 'pc-box' }, svg);
  const bar = h('div', { class: 'pc-bar' });
  const foot = h('div', { class: 'pc-foot small mute' });
  const el = h('div', { class: 'pc' }, bar, read, box, foot);
  let d = null, from = 0, to = 0, busy = false, error = '', hover = -1, geo = null, raf = 0;

  const f = (v) => fmtPrice(v, d?.currency);
  const when = (t) => { const x = new Date(t); return prefs.interval === '5m' || prefs.interval === '1h' ? x.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : x.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }); };

  function controls() {
    const tog = (k, label) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(prefs[k]), onclick: () => { prefs[k] = !prefs[k]; controls(); draw(); } }, label);
    const zoom = (k) => { if (!d) return; const n = to - from, m = Math.max(20, Math.min(d.bars.length, Math.round(n * k))); to = Math.min(d.bars.length, Math.max(m, to)); from = Math.max(0, to - m); draw(); };
    clear(bar).append(
      seg(INTERVALS, prefs.interval, (v) => { prefs.interval = v; d = null; controls(); load(); }, 'Kerzenlänge'),
      h('div', { class: 'chips' }, tog('ma', 'Durchschnitte'), tog('bb', 'Bollinger'), tog('levels', 'Marken'), tog('volume', 'Volumen'), tog('rsi', 'RSI'), tog('macd', 'MACD')),
      h('div', { class: 'grow' }),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Zoom' }, h('button', { type: 'button', title: 'Weniger Kerzen', onclick: () => zoom(0.66) }, '+'), h('button', { type: 'button', title: 'Mehr Kerzen', onclick: () => zoom(1.5) }, '−'), h('button', { type: 'button', onclick: () => { if (d) { from = 0; to = d.bars.length; draw(); } } }, 'alles')));
  }

  async function load() {
    if (busy) return;
    busy = true; error = '';
    const iv = prefs.interval;
    if (!d) draw();
    try {
      const r = await api.candles({ symbol, interval: iv });
      if (iv !== prefs.interval) { busy = false; load(); return; }
      const same = d && d.interval === r.interval, atEnd = !d || to >= d.bars.length;
      const n = same ? to - from : Math.min(START[iv], r.bars.length);
      d = r;
      if (!same || atEnd) { to = r.bars.length; from = Math.max(0, to - n); }
      self.at = Date.now();
    } catch (e) { error = String(e.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''); }
    busy = false;
    draw();
  }

  const queue = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

  function draw() {
    const W = box.clientWidth;
    clear(svg);
    geo = null;
    if (!W) return;
    if (!d) { box.style.height = '320px'; clear(read).append(error ? h('span', { class: 'down' }, error) : h('span', { class: 'mute' }, spinner(), ' Kerzen werden geladen …')); clear(foot); return; }
    if (d.bars.length < 3) { box.style.height = '80px'; clear(read).append(h('span', { class: 'mute' }, 'Für diesen Zeitraum gibt es keine Kerzen.')); return; }
    const hasV = prefs.volume && d.bars.some((b) => b[5] > 0);
    const hP = 300, hV = hasV ? 54 : 0, hR = prefs.rsi ? 78 : 0, hM = prefs.macd ? 78 : 0, gap = 14, pR = 74, pB = 20;
    const H = hP + (hV ? hV + gap : 0) + (hR ? hR + gap : 0) + (hM ? hM + gap : 0) + pB;
    box.style.height = H + 'px';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const n = to - from, step = (W - pR) / n, X = (i) => (i - from + 0.5) * step, bw = Math.max(1, Math.min(13, step * 0.7));
    const vis = d.bars.slice(from, to), I = d.ind;
    let hi = Math.max(...vis.map((b) => b[2])), lo = Math.min(...vis.map((b) => b[3]));
    const maKeys = prefs.ma ? Object.keys(LINES).filter((k) => I[k]) : [];
    for (const k of maKeys) for (let i = from; i < to; i++) if (isNum(I[k][i]) && I[k][i] < hi * 1.25 && I[k][i] > lo * 0.75) { hi = Math.max(hi, I[k][i]); lo = Math.min(lo, I[k][i]); }
    if (prefs.bb) for (let i = from; i < to; i++) { if (isNum(I.bbUp[i])) hi = Math.max(hi, I.bbUp[i]); if (isNum(I.bbLow[i])) lo = Math.min(lo, I.bbLow[i]); }
    for (const l of self.lines) if (l.price < hi * 1.3 && l.price > lo * 0.75) { hi = Math.max(hi, l.price); lo = Math.min(lo, l.price); }
    const pad = (hi - lo) * 0.06 || hi * 0.02; hi += pad; lo -= pad;
    const Y = (v) => ((hi - v) / (hi - lo)) * hP;
    const text = (x, y, t, cls = 'ax', anchor = 'start') => S(svg, 'text', { x, y, class: cls, 'text-anchor': anchor }, null, t);
    const path = (arr, y, color, cls = 'line thin') => { let p = '', pen = false; for (let i = from; i < to; i++) { const v = arr[i]; if (!isNum(v)) { pen = false; continue; } p += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; } if (p) S(svg, 'path', { d: p, class: cls }, { stroke: color }); };

    for (const t of ticks(lo, hi, 5)) { S(svg, 'line', { x1: 0, x2: W - pR, y1: Y(t), y2: Y(t), class: 'grid' }); text(W - pR + 8, Y(t) + 4, f(t)); }
    // time labels
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - pR) / 92))));
    const tl = (t) => { const x = new Date(t); return prefs.interval === '5m' ? x.toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : prefs.interval === '1h' ? x.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : x.toLocaleDateString('de-DE', { month: 'short', year: '2-digit', timeZone: 'UTC' }); };
    let lastLabel = '';
    for (let i = from + Math.floor(every / 2); i < to; i += every) { const l = tl(d.bars[i][0]); if (l !== lastLabel) text(X(i), H - 5, l, 'ax', 'middle'); lastLabel = l; }

    // supports and resistances of the daily chart; their names are written last, over the candles
    const marks = [];
    if (prefs.levels && d.picture) for (const [list, color, sign] of [[d.picture.levels.support, 'var(--up)', 'U'], [d.picture.levels.resistance, 'var(--down)', 'W']]) list.forEach((z, k) => { if (z.price > hi || z.price < lo) return; S(svg, 'line', { x1: 0, x2: W - pR, y1: Y(z.price), y2: Y(z.price), class: 'lvl' }, { stroke: color }); marks.push([Y(z.price) - 3, `${sign}${k + 1} ${f(z.price)}`]); });
    if (prefs.bb) { path(I.bbUp, Y, 'var(--mute)', 'line thin dash'); path(I.bbLow, Y, 'var(--mute)', 'line thin dash'); }
    // candles: falling ones are filled, rising ones hollow, so they can be told apart without colour
    for (let i = from; i < to; i++) {
      const [, o, hh, l, c] = d.bars[i], up = c >= o, col = up ? 'var(--up)' : 'var(--down)', x = X(i), y0 = Y(Math.max(o, c)), y1 = Y(Math.min(o, c));
      S(svg, 'path', { d: `M${x},${Y(hh)}V${y0}M${x},${y1}V${Y(l)}`, class: 'wick' }, { stroke: col });
      S(svg, 'rect', { x: x - bw / 2, width: bw, y: y0, height: Math.max(1, y1 - y0) }, { fill: up && bw > 3 ? 'var(--panel)' : col, stroke: col, strokeWidth: 1 });
    }
    for (const k of maKeys) path(I[k], Y, LINES[k][1]);
    const last = d.bars[d.bars.length - 1][4];
    if (to === d.bars.length && last < hi && last > lo) {
      S(svg, 'line', { x1: 0, x2: W - pR, y1: Y(last), y2: Y(last), class: 'now' });
      S(svg, 'rect', { x: W - pR + 3, y: Y(last) - 10, width: pR - 4, height: 20, rx: 4 }, { fill: 'var(--ink)' });
      text(W - pR + 8, Y(last) + 4, f(last), 'tagtxt');
    }
    // own trades
    for (const t of self.trades) {
      const ms = Date.parse(t.date); let k = -1;
      for (let i = from; i < to; i++) if (d.bars[i][0] <= ms + 12 * 3600e3) k = i; else break;
      if (k < from || k < 0 || (k === from && ms < d.bars[from][0] - 7 * 864e5)) continue;
      const buy = t.type === 'BUY', y = buy ? Y(d.bars[k][3]) + 14 : Y(d.bars[k][2]) - 14, x = X(k);
      const m = S(svg, 'path', { d: buy ? `M${x},${y - 7}l6,10h-12z` : `M${x},${y + 7}l6,-10h-12z`, class: 'trade' }, { fill: buy ? 'var(--up)' : 'var(--down)' });
      m.append(h('svg:title', null, `${buy ? 'Kauf' : 'Verkauf'} ${date(t.date)}: ${t.shares.toLocaleString('de-DE', { maximumFractionDigits: 4 })} Stück`));
    }

    // stop, entry and target of a swing trade; names of close lines go above and below instead of over each other
    let used = -99;
    for (const l of self.lines.filter((x) => x.price < hi && x.price > lo).sort((a, b) => b.price - a.price)) {
      const y = Y(l.price);
      S(svg, 'line', { x1: 0, x2: W - pR, y1: y, y2: y, class: 'plan' }, { stroke: l.color });
      used = y - 5 - used < 13 ? Math.max(y + 13, used + 13) : y - 5;
      text(W - pR - 6, used, `${l.label} ${f(l.price)}`, 'plan-t', 'end').style.fill = l.color;
    }
    for (const [y, t] of marks) text(4, y, t);

    let top = hP + gap;
    if (hV) {
      const mx = Math.max(...vis.map((b) => b[5] || 0)), y0 = top;
      for (let i = from; i < to; i++) { const b = d.bars[i], k = ((b[5] || 0) / mx) * hV; if (k > 0.5) S(svg, 'rect', { x: X(i) - bw / 2, width: bw, y: y0 + hV - k, height: k }, { fill: b[4] >= b[1] ? 'var(--up)' : 'var(--down)', opacity: 0.45 }); }
      text(0, y0 + 9, 'Volumen'); text(W - pR + 8, y0 + 10, nf.format(mx));
      top += hV + gap;
    }
    if (hR) {
      const y0 = top, R = (v) => y0 + ((100 - v) / 100) * hR;
      S(svg, 'rect', { x: 0, width: W - pR, y: R(70), height: R(30) - R(70), class: 'bandfill' });
      for (const v of [70, 30]) { S(svg, 'line', { x1: 0, x2: W - pR, y1: R(v), y2: R(v), class: 'grid' }); text(W - pR + 8, R(v) + 4, String(v)); }
      path(I.rsi, R, 'var(--s1)');
      text(0, y0 + 9, `RSI 14${isNum(I.rsi[to - 1]) ? ': ' + Math.round(I.rsi[to - 1]) : ''}`);
      top += hR + gap;
    }
    if (hM) {
      const y0 = top, arr = [...I.macd.slice(from, to), ...I.macdSignal.slice(from, to), ...I.macdHist.slice(from, to)].filter(isNum), mx = Math.max(1e-9, ...arr.map(Math.abs)), M = (v) => y0 + hM / 2 - (v / mx) * (hM / 2);
      S(svg, 'line', { x1: 0, x2: W - pR, y1: M(0), y2: M(0), class: 'base' });
      for (let i = from; i < to; i++) { const v = I.macdHist[i]; if (isNum(v)) S(svg, 'rect', { x: X(i) - bw / 2, width: bw, y: Math.min(M(v), M(0)), height: Math.max(0.5, Math.abs(M(v) - M(0))) }, { fill: v >= 0 ? 'var(--up)' : 'var(--down)', opacity: 0.45 }); }
      path(I.macd, M, 'var(--s1)'); path(I.macdSignal, M, 'var(--s2)');
      text(0, y0 + 9, 'MACD 12/26/9');
    }
    const cross = S(svg, 'line', { y1: 0, y2: H - pB, class: 'cross' }), crossY = S(svg, 'line', { x1: 0, x2: W - pR, class: 'cross' });
    cross.style.display = crossY.style.display = 'none';
    geo = { step, X, Y, W, pR, hP, cross, crossY, lo, hi };
    readout(hover >= from && hover < to ? hover : -1);
    clear(foot).append(
      h('span', { class: 'legend' }, maKeys.map((k) => h('span', null, h('i', { style: { background: LINES[k][1] } }), LINES[k][0])), prefs.macd ? [h('span', null, h('i', { style: { background: 'var(--s1)' } }), 'MACD'), h('span', null, h('i', { style: { background: 'var(--s2)' } }), 'Signal')] : null),
      h('span', null, `Quelle: ${d.source}. Gefüllte Kerze = gefallen, hohle = gestiegen. U = Unterstützung, W = Widerstand. Ziehen verschiebt, nach einem Klick zoomt das Mausrad.`));
  }

  function readout(i) {
    const k = i >= 0 ? i : d.bars.length - 1, [t, o, hh, l, c, v] = d.bars[k], prev = d.bars[k - 1]?.[4], ch = prev ? (c / prev - 1) * 100 : undefined;
    const p = (label, val, cls = '') => h('span', null, h('span', { class: 'mute' }, label + ' '), h('b', { class: cls }, val));
    clear(read).append(h('b', null, when(t)), p('Eröffnung', f(o)), p('Hoch', f(hh)), p('Tief', f(l)), p('Schluss', f(c)), isNum(ch) ? h('b', { class: ch >= 0 ? 'up' : 'down' }, pct(ch)) : '', v > 0 ? p('Volumen', nf.format(v)) : '');
    if (geo) { geo.cross.style.display = i >= 0 ? '' : 'none'; if (i >= 0) { geo.cross.setAttribute('x1', geo.X(i)); geo.cross.setAttribute('x2', geo.X(i)); } }
  }

  // mouse, wheel, keyboard
  let drag = null;
  const index = (e) => { const r = svg.getBoundingClientRect(); return Math.max(from, Math.min(to - 1, from + Math.floor((e.clientX - r.left) / geo.step))); };
  svg.addEventListener('pointermove', (e) => {
    if (!geo) return;
    if (drag) { const mv = Math.round((drag.x - e.clientX) / geo.step), n = drag.to - drag.from; const a = Math.max(0, Math.min(d.bars.length - n, drag.from + mv)); if (a !== from) { from = a; to = a + n; queue(); } return; }
    hover = index(e); readout(hover);
    const r = svg.getBoundingClientRect(), y = e.clientY - r.top;
    geo.crossY.style.display = y < geo.hP ? '' : 'none'; geo.crossY.setAttribute('y1', y); geo.crossY.setAttribute('y2', y);
  });
  svg.addEventListener('pointerleave', () => { hover = -1; if (d && geo) { readout(-1); geo.crossY.style.display = 'none'; } });
  svg.addEventListener('pointerdown', (e) => { if (!geo) return; drag = { x: e.clientX, from, to }; svg.setPointerCapture(e.pointerId); svg.classList.add('drag'); });
  const end = () => { drag = null; svg.classList.remove('drag'); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', (e) => {
    if (!geo || !(e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    // plain scrolling of the page stays possible: only zoom while the chart has the focus or with a modifier key
    if (!(e.ctrlKey || e.metaKey) && document.activeElement !== svg) return;
    e.preventDefault();
    const n = to - from, k = Math.max(20, Math.min(d.bars.length, Math.round(n * (e.deltaY > 0 ? 1.15 : 0.87)))), at = index(e), share = (at - from) / n;
    from = Math.max(0, Math.min(d.bars.length - k, Math.round(at - share * k))); to = from + k; queue();
  }, { passive: false });
  svg.addEventListener('keydown', (e) => {
    if (!d || !geo) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); hover = Math.max(from, Math.min(to - 1, (hover < 0 ? to - 1 : hover) + (e.key === 'ArrowRight' ? 1 : -1))); readout(hover); }
  });
  new ResizeObserver(() => draw()).observe(box);

  Object.assign(self, {
    el, load, redraw: queue,
    tick(prices) {
      const p = prices[symbol];
      if (!(p > 0) || !d || !el.isConnected) return;
      const b = d.bars[d.bars.length - 1];
      if (p / b[4] > 1.5 || p / b[4] < 0.66 || p === b[4]) return;
      b[4] = p; b[2] = Math.max(b[2], p); b[3] = Math.min(b[3], p);
      if (!drag) queue();
      if (Date.now() - self.at > 90e3) { self.at = Date.now(); load(); }
    },
  });
  cards.set(symbol, self);
  if (cards.size > 8) cards.delete(cards.keys().next().value);
  controls();
  load();
  return el;
}
