import { h, clear } from './dom.js';
import { isNum } from './format.js';

/**
 * Charts for company figures. One axis per chart, thin marks, hairline grid, direct labels, a
 * tooltip for mouse and keyboard (arrow keys). Colours come from the tokens of the app; text never
 * wears the colour of a series.
 */
const nf = (d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const f1 = (v, d = 1) => nf(d).format(v).replace('-', '−');

function S(svg, tag, attrs, style, text) {
  const el = h('svg:' + tag, attrs);
  if (style) Object.assign(el.style, style);
  if (text !== undefined) el.textContent = text;
  svg.append(el);
  return el;
}

/** Rounded steps for an axis. */
export function ticks(lo, hi, n = 3) {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m >= 5 ? 10 : m >= 2.5 ? 5 : m >= 1.5 ? 2 : m >= 1 ? 1 : 1) * p;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return out;
}

/**
 * Frame of every chart: redraws on resize, shows the tooltip, moves with the arrow keys.
 * draw({svg, W, H, S}) returns { n, at(x, y) => i, show(i) => {x, y, title, lines}, hide() } or nothing.
 */
export function plot(draw, { height = 150, label = 'Diagramm', cls = '' } = {}) {
  const svg = h('svg:svg', { role: 'img', 'aria-label': label, tabindex: 0 });
  const tip = h('div', { class: 'tip', hidden: true });
  const box = h('div', { class: 'fv ' + cls, style: { height: height + 'px' } }, svg, tip);
  let api = null, on = -1, width = 0;
  const hide = () => { if (on >= 0) api?.hide?.(); on = -1; tip.hidden = true; };
  const show = (i) => {
    if (!api?.show || i < 0 || i >= api.n) { hide(); return; }
    if (i === on) return;
    api.hide?.();
    on = i;
    const t = api.show(i);
    if (!t) { hide(); return; }
    clear(tip).append(h('b', null, t.title), ...(t.lines || []).filter(Boolean).map((l) => h('div', { class: 'tl' }, l.color ? h('i', { style: { background: l.color } }) : null, l.label ? h('span', null, l.label) : null, h('strong', null, l.value))));
    tip.hidden = false;
    const w = tip.offsetWidth, W = box.clientWidth;
    tip.style.left = `${Math.max(0, Math.min(W - w, t.x + (t.x > W / 2 ? -w - 12 : 12)))}px`;
    tip.style.top = `${Math.max(0, Math.min(box.clientHeight - tip.offsetHeight, (t.y ?? 10) - 10))}px`;
  };
  const redraw = () => { width = box.clientWidth; if (!width) return; hide(); clear(svg); svg.setAttribute('viewBox', `0 0 ${width} ${height}`); api = draw({ svg, W: width, H: height, S: (...a) => S(svg, ...a) }) || null; svg.append(...svg.querySelectorAll('text')); }; // words above the lines, with a halo in the colour of the card
  new ResizeObserver(() => { if (box.clientWidth !== width) redraw(); }).observe(box);
  svg.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(); show(api?.at?.(e.clientX - r.left, e.clientY - r.top) ?? -1); });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (!api?.n) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(on < 0 ? api.n - 1 : Math.max(0, Math.min(api.n - 1, on + (e.key === 'ArrowRight' ? 1 : -1)))); }
    if (e.key === 'Escape') hide();
  });
  box.redraw = (fn) => { if (fn) draw = fn; redraw(); };
  return box;
}

const roundedTop = (x, y, w, hh, r) => { const k = Math.min(r, w / 2, hh); return `M${x},${y + hh}V${y + k}Q${x},${y} ${x + k},${y}H${x + w - k}Q${x + w},${y} ${x + w},${y + k}V${y + hh}Z`; };
const roundedBottom = (x, y, w, hh, r) => { const k = Math.min(r, w / 2, hh); return `M${x},${y}V${y + hh - k}Q${x},${y + hh} ${x + k},${y + hh}H${x + w - k}Q${x + w},${y + hh} ${x + w},${y + hh - k}V${y}Z`; };

/** Shows only as many labels under the axis as fit; the first one starts at the edge instead of hanging over it. */
function xLabels(S, labels, X, y, W, size = 46) {
  const every = Math.max(1, Math.ceil((labels.length * size) / Math.max(1, W)));
  const list = labels.map((l, i) => ({ l, x: X(i), w: l.length * 6.2 })).filter((_, i) => (labels.length - 1 - i) % every === 0);
  const [a, b] = list;
  if (a && a.x < a.w / 2) { a.x = a.w / 2; if (b && a.w + 8 > b.x - b.w / 2) list.shift(); }
  for (const { l, x } of list) S('text', { x, y, 'text-anchor': 'middle', class: 'ax' }, null, l);
}

/**
 * Bars per year or quarter; estimates are pale with a dashed outline.
 * @param {{items:{label,v,est?,tip?:object[]}[], fmt:(v)=>string, color?:string, height?:number, label?:string}} o
 */
export function bars({ items, fmt, color = 'var(--s1)', height = 150, label = '', axis }) {
  const list = items.filter((x) => isNum(x.v) || x.keep);
  if (list.filter((x) => isNum(x.v)).length < 2) return h('div', { class: 'fv-empty' }, 'keine Angaben');
  return plot(({ S, W, H }) => {
    const vals = list.map((x) => x.v).filter(isNum), hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    const pT = hi > 0 ? 18 : 8, pB = lo < 0 ? 32 : 18, pL = 2, pR = 2, span = hi - lo || 1;
    const Y = (v) => pT + ((hi - v) / span) * (H - pT - pB);
    const step = (W - pL - pR) / list.length, w = Math.min(24, Math.max(2, step - Math.max(2, step * 0.28)));
    const X = (i) => pL + step * (i + 0.5);
    for (const t of ticks(lo, hi, 2)) if (t !== 0) { S('line', { x1: 0, x2: W, y1: Y(t), y2: Y(t), class: 'grid' }); S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, (axis || fmt)(t, true)); }
    S('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: 'base' });
    const marks = list.map((x, i) => {
      if (!isNum(x.v)) return null;
      const y = Math.min(Y(x.v), Y(0)), hh = Math.max(1, Math.abs(Y(x.v) - Y(0)));
      return S('path', { d: (x.v >= 0 ? roundedTop : roundedBottom)(X(i) - w / 2, y, w, hh, 4), class: x.est ? 'est' : '' }, { fill: color, stroke: x.est ? color : 'none' });
    });
    const lastReal = list.map((x) => !x.est && isNum(x.v)).lastIndexOf(true);
    if (lastReal >= 0) {
      // with estimates to the right the number ends at its own bar instead of running into theirs
      const t = fmt(list[lastReal].v), v = list[lastReal].v, end = lastReal < list.length - 1 || X(lastReal) + t.length * 3.4 > W;
      S('text', { x: end ? Math.max(t.length * 6.6, X(lastReal) + w / 2 + (lastReal < list.length - 1 ? 0 : 1)) : X(lastReal), y: v >= 0 ? Y(v) - 5 : Y(v) + 12, 'text-anchor': end ? 'end' : 'middle', class: 'val' }, null, t);
    }
    xLabels(S, list.map((x) => x.label), X, H - 4, W - pL - pR, list[0].label.length > 4 ? 48 : 34);
    return {
      n: list.length, at: (x) => Math.max(0, Math.min(list.length - 1, Math.floor((x - pL) / step))),
      show(i) { marks.forEach((m, k) => m?.classList.toggle('dim', k !== i)); const x = list[i]; return { x: X(i), y: isNum(x.v) ? Y(x.v) : 20, title: x.label + (x.est ? ' (Schätzung)' : ''), lines: x.tip || [{ value: fmt(x.v) }] }; },
      hide() { marks.forEach((m) => m?.classList.remove('dim')); },
    };
  }, { height, label });
}

/** Lines over the same labels, named at their end. */
export function lines({ labels, series, fmt, height = 150, label = '', zero = false, refs = [] }) {
  const sets = series.filter((s) => s.values.filter(isNum).length > 1);
  if (!sets.length) return h('div', { class: 'fv-empty' }, 'keine Angaben');
  return plot(({ S, W, H }) => {
    const all = [...sets.flatMap((s) => s.values.filter(isNum)), ...refs.map((r) => r.v)];
    let hi = Math.max(...all), lo = Math.min(...all);
    if (zero) { hi = Math.max(0, hi); lo = Math.min(0, lo); }
    const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1; hi += pad; lo -= zero && lo >= 0 ? 0 : pad;
    const last = (s) => s.values[s.values.map(isNum).lastIndexOf(true)];
    const pR = Math.min(W * 0.45, Math.max(...sets.map((s) => `${s.name ? s.name + ' ' : ''}${fmt(last(s))}`.length)) * 6.7 + 12), pT = 10, pB = 18, pL = 2;
    const Y = (v) => pT + ((hi - v) / (hi - lo)) * (H - pT - pB), X = (i) => pL + (labels.length > 1 ? (i / (labels.length - 1)) * (W - pL - pR - 6) : 0);
    const T = ticks(lo, hi, 2), whole = T.every(Number.isInteger);
    for (const t of T) { S('line', { x1: 0, x2: W - pR, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }); S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, fmt(t, whole)); }
    for (const r of refs) { S('line', { x1: 0, x2: W - pR, y1: Y(r.v), y2: Y(r.v), class: 'ref' }); S('text', { x: 4, y: Y(r.v) - 4, class: 'ax strong' }, null, r.label); }
    const ends = [];
    for (const s of sets) {
      let d = '', pen = false;
      s.values.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; });
      S('path', { d, class: 'line' }, { stroke: s.color });
      const k = s.values.map(isNum).lastIndexOf(true);
      ends.push({ s, k, y: Y(s.values[k]) });
    }
    // names at the ends, pushed apart when they would overlap
    const place = [...ends].sort((a, b) => a.y - b.y).map((e) => ({ ...e, ly: e.y }));
    for (let i = 1; i < place.length; i++) place[i].ly = Math.max(place[i].ly, place[i - 1].ly + 13);
    const over = place.length ? place[place.length - 1].ly - (H - pB) : 0;
    if (over > 0) for (let i = place.length - 1; i >= 0; i--) place[i].ly = Math.min(place[i].ly - (i === place.length - 1 ? over : 0), i < place.length - 1 ? place[i + 1].ly - 13 : Infinity);
    for (const e of place) {
      S('circle', { cx: X(e.k), cy: e.y, r: 4, class: 'dot' }, { fill: e.s.color });
      S('text', { x: X(e.k) + 9, y: e.ly + 4, class: 'val' }, null, `${e.s.name ? e.s.name + ' ' : ''}${fmt(e.s.values[e.k])}`);
    }
    xLabels(S, labels, X, H - 4, W - pR, String(labels[0] || '').length > 4 ? 48 : 34);
    const cross = S('line', { y1: pT, y2: H - pB, class: 'cross' }); cross.style.display = 'none';
    const dots = sets.map((s) => { const c = S('circle', { r: 4, class: 'dot' }, { fill: s.color }); c.style.display = 'none'; return c; });
    return {
      n: labels.length, at: (x) => Math.max(0, Math.min(labels.length - 1, Math.round(((x - pL) / Math.max(1, W - pL - pR - 6)) * (labels.length - 1)))),
      show(i) {
        cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.style.display = '';
        sets.forEach((s, k) => { const v = s.values[i]; dots[k].style.display = isNum(v) ? '' : 'none'; if (isNum(v)) { dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', Y(v)); } });
        return { x: X(i), y: 12, title: labels[i], lines: sets.map((s) => ({ color: s.color, label: s.name, value: isNum(s.values[i]) ? fmt(s.values[i]) : '–' })) };
      },
      hide() { cross.style.display = 'none'; dots.forEach((d) => { d.style.display = 'none'; }); },
    };
  }, { height, label });
}

/**
 * A value over time on a true time axis, optionally with its usual range: the middle half as a
 * band, the median dashed.
 * @param {{points:[string, number][], q25?, median?, q75?, fmt:(v, whole?:boolean)=>string, height?:number, name?:string, full?:boolean}} o
 */
export function band({ points, q25, median, q75, fmt, height = 220, label = '', name = '', full = false }) {
  const p = points.filter((x) => isNum(x[1]));
  if (p.length < 3) return h('div', { class: 'fv-empty' }, 'Zu wenig Geschichte für einen Vergleich.');
  return plot(({ S, W, H }) => {
    const vals = p.map((x) => x[1]).sort((a, b) => a - b), end = p[p.length - 1];
    // single wild months must not flatten the rest
    let hi = full ? vals[vals.length - 1] : Math.min(vals[vals.length - 1], Math.max(vals[Math.floor(vals.length * 0.97)] * 1.15, end[1] * 1.05)), lo = full ? vals[0] : Math.max(vals[0], Math.min(vals[Math.floor(vals.length * 0.03)], end[1]) * 0.85);
    if (vals[0] < 0) lo = vals[0];
    const pad = (hi - lo) * 0.06 || 1; hi += pad; lo = Math.max(vals[0] >= 0 ? 0 : -Infinity, lo - pad);
    const now = `heute ${fmt(end[1])}`, pL = 2, pR = Math.max(now.length, isNum(median) ? `Median ${fmt(median)}`.length : 0) * 6.7 + 12, pT = 10, pB = 20, t0 = Date.parse(p[0][0]), t1 = Date.parse(end[0]);
    const X = (d) => pL + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (W - pL - pR), Y = (v) => pT + ((hi - Math.max(lo, Math.min(hi, v))) / (hi - lo)) * (H - pT - pB);
    if (isNum(q25) && isNum(q75)) S('rect', { x: pL, width: W - pL - pR, y: Y(q75), height: Math.max(1, Y(q25) - Y(q75)), class: 'bandfill' });
    const T = ticks(lo, hi, 4), whole = T.every(Number.isInteger);
    for (const t of T) { S('line', { x1: 0, x2: W - pR, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }); S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, fmt(t, whole)); }
    if (isNum(median)) S('line', { x1: pL, x2: W - pR, y1: Y(median), y2: Y(median), class: 'ref' });
    S('path', { d: p.map((x, i) => `${i ? 'L' : 'M'}${X(x[0]).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(''), class: 'line' }, { stroke: 'var(--s1)' });
    const yl = Y(end[1]), ym = isNum(median) ? Y(median) : -99;
    const shift = Math.abs(yl - ym) < 14 ? (yl <= ym ? -1 : 1) * (14 - Math.abs(yl - ym)) : 0;
    S('circle', { cx: X(end[0]), cy: yl, r: 5, class: 'dot' }, { fill: 'var(--s1)' });
    S('text', { x: W - pR + 10, y: yl + 4 + shift, class: 'val' }, null, now);
    if (isNum(median)) S('text', { x: W - pR + 10, y: ym + 4, class: 'ax' }, null, `Median ${fmt(median)}`);
    // years on a long axis, quarters on a short one
    const y0 = Number(p[0][0].slice(0, 4)), y1 = Number(end[0].slice(0, 4)), long = (t1 - t0) / 864e5 > 1500;
    const marks = [];
    for (let y = y0; y <= y1; y++) for (const m of long ? ['01'] : ['01', '04', '07', '10']) { const d = `${y}-${m}-01`; if (Date.parse(d) > t0 && Date.parse(d) < t1) marks.push([d, long ? String(y) : new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }).replace('.', '')]); }
    const every = Math.max(1, Math.ceil((marks.length * (long ? 44 : 56)) / (W - pR)));
    marks.forEach(([d, l], i) => { if ((marks.length - 1 - i) % every === 0) S('text', { x: Math.max(16, X(d)), y: H - 5, 'text-anchor': 'middle', class: 'ax' }, null, l); });
    const cross = S('line', { y1: pT, y2: H - pB, class: 'cross' }), dot = S('circle', { r: 4, class: 'dot' }, { fill: 'var(--s1)' });
    cross.style.display = dot.style.display = 'none';
    const day = p.length / ((t1 - t0) / 864e5) > 0.1; // more than one point a week: show the day
    return {
      n: p.length, at: (x) => { const t = t0 + ((x - pL) / (W - pL - pR)) * (t1 - t0); let b = 0; for (let i = 1; i < p.length; i++) if (Math.abs(Date.parse(p[i][0]) - t) < Math.abs(Date.parse(p[b][0]) - t)) b = i; return b; },
      show(i) { const [d, v] = p[i]; for (const a of ['x1', 'x2']) cross.setAttribute(a, X(d)); dot.setAttribute('cx', X(d)); dot.setAttribute('cy', Y(v)); cross.style.display = dot.style.display = ''; return { x: X(d), y: 12, title: new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', day ? { day: 'numeric', month: 'long', year: 'numeric' } : { month: 'long', year: 'numeric' }), lines: [{ label: name, value: fmt(v) }] }; },
      hide() { cross.style.display = dot.style.display = 'none'; },
    };
  }, { height, label });
}

/** Price ranges of several methods under each other, with the current price as a line through all. */
export function ranges({ rows, price, fmt, label = '' }) {
  if (!rows.length) return h('div', { class: 'fv-empty' }, 'keine Angaben');
  const row = 40, height = rows.length * row + 34;
  return plot(({ S, W, H }) => {
    const hi = Math.max(price, ...rows.map((r) => r.high)) * 1.04, lo = Math.min(price, ...rows.map((r) => r.low)) * 0.9;
    const pL = Math.min(150, W * 0.3), pR = 10, X = (v) => pL + ((v - lo) / (hi - lo || 1)) * (W - pL - pR);
    for (const t of ticks(lo, hi, Math.max(2, Math.floor((W - pL) / 110)))) { S('line', { x1: X(t), x2: X(t), y1: 22, y2: H - 12, class: 'grid' }); S('text', { x: X(t), y: H, 'text-anchor': 'middle', class: 'ax' }, null, fmt(t, true)); }
    const marks = rows.map((r, i) => {
      const y = 26 + i * row + 12;
      S('text', { x: 0, y: y + 4, class: 'lab' }, null, r.label);
      const el = r.low === r.high ? S('circle', { cx: X(r.low), cy: y, r: 6, class: 'dot' }, { fill: 'var(--s1)' }) : S('rect', { x: X(r.low), y: y - 5, width: Math.max(3, X(r.high) - X(r.low)), height: 10, rx: 4 }, { fill: 'var(--s1)', opacity: 0.85 });
      if (isNum(r.mid) && r.low !== r.high) S('line', { x1: X(r.mid), x2: X(r.mid), y1: y - 8, y2: y + 8, class: 'mid' });
      if (r.low !== r.high) S('text', { x: X(r.low), y: y + 18, 'text-anchor': X(r.low) < pL + 24 ? 'start' : 'middle', class: 'ax' }, null, fmt(r.low));
      S('text', { x: X(r.high), y: y + 18, 'text-anchor': X(r.high) > W - 34 ? 'end' : 'middle', class: 'ax' }, null, fmt(r.high));
      return el;
    });
    S('line', { x1: X(price), x2: X(price), y1: 18, y2: H - 12, class: 'now' });
    S('text', { x: X(price), y: 12, 'text-anchor': X(price) > W - 50 ? 'end' : X(price) < pL + 40 ? 'start' : 'middle', class: 'val' }, null, `Kurs ${fmt(price)}`);
    return {
      n: rows.length, at: (x, y) => Math.max(0, Math.min(rows.length - 1, Math.floor((y - 20) / row))),
      show(i) { marks.forEach((m, k) => m.classList.toggle('dim', k !== i)); const r = rows[i]; return { x: Math.min(W - 40, X(r.high)), y: 26 + i * row, title: r.label, lines: [{ value: r.text || '' }, r.low !== r.high ? { label: 'Spanne', value: `${fmt(r.low)} bis ${fmt(r.high)}` } : null, isNum(r.mid) ? { label: 'Mitte', value: `${fmt(r.mid)} (${r.mid >= price ? '+' : '−'}${f1(Math.abs(r.mid / price - 1) * 100, 0)} %)` } : null] }; },
      hide() { marks.forEach((m) => m.classList.remove('dim')); },
    };
  }, { height, label });
}

/** Price so far and where the three scenarios lead. */
export function fan({ past, price, list, years, fmt, height = 220, label = '' }) {
  return plot(({ S, W, H }) => {
    const now = Date.now(), end = now + years * 365.25 * 864e5, hist = past.filter((p) => isNum(p[1]) && Date.parse(p[0]) > now - 5 * 365 * 864e5);
    const t0 = hist.length ? Date.parse(hist[0][0]) : now - 365 * 864e5;
    const hi = Math.max(price, ...hist.map((p) => p[1]), ...list.map((s) => s.price)) * 1.05, lo = 0;
    const pL = 2, pR = 104, pT = 12, pB = 20, X = (t) => pL + ((t - t0) / (end - t0)) * (W - pL - pR), Y = (v) => pT + ((hi - v) / (hi - lo)) * (H - pT - pB);
    for (const t of ticks(lo, hi, 3)) { S('line', { x1: 0, x2: W - pR, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }); if (t) S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, fmt(t, true)); }
    if (hist.length > 1) S('path', { d: hist.map((p, i) => `${i ? 'L' : 'M'}${X(Date.parse(p[0])).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('') + `L${X(now)},${Y(price)}`, class: 'line' }, { stroke: 'var(--ink2)' });
    const COL = { bear: 'var(--down)', base: 'var(--s1)', bull: 'var(--up)' };
    const ends = list.map((s) => {
      let d = `M${X(now)},${Y(price)}`;
      for (let k = 1; k <= 20; k++) { const f = k / 20, v = s.price > 0 ? price * (s.price / price) ** f : price * (1 - f); d += `L${X(now + f * (end - now)).toFixed(1)},${Y(v).toFixed(1)}`; }
      S('path', { d, class: 'line' }, { stroke: COL[s.id] });
      S('circle', { cx: X(end), cy: Y(s.price), r: 4, class: 'dot' }, { fill: COL[s.id] });
      return { s, y: Y(s.price) };
    }).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 28);
    for (const e of ends) { S('text', { x: X(end) + 10, y: e.y, class: 'val' }, null, `${e.s.name} ${fmt(e.s.price)}`); S('text', { x: X(end) + 10, y: e.y + 13, class: 'ax' }, null, `${e.s.perYear >= 0 ? '+' : '−'}${f1(Math.abs(e.s.perYear))} % im Jahr`); }
    S('line', { x1: X(now), x2: X(now), y1: pT, y2: H - pB, class: 'cross' });
    S('text', { x: X(now), y: H - 5, 'text-anchor': 'middle', class: 'ax' }, null, 'heute');
    S('text', { x: X(end), y: H - 5, 'text-anchor': 'middle', class: 'ax' }, null, String(new Date(end).getFullYear()));
    return null;
  }, { height, label });
}

/** Results per share against the estimate, quarter by quarter. */
export function beats({ rows, fmt, height = 150, label = '' }) {
  const list = rows.filter((r) => isNum(r.eps) && isNum(r.est));
  if (list.length < 3) return h('div', { class: 'fv-empty' }, 'keine Angaben');
  return plot(({ S, W, H }) => {
    const all = list.flatMap((r) => [r.eps, r.est]); let hi = Math.max(...all), lo = Math.min(...all); const pad = (hi - lo) * 0.15 || 0.1; hi += pad; lo -= pad;
    const pT = 10, pB = 18, step = W / list.length, X = (i) => step * (i + 0.5), Y = (v) => pT + ((hi - v) / (hi - lo)) * (H - pT - pB);
    for (const t of ticks(lo, hi, 2)) { S('line', { x1: 0, x2: W, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }); S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, fmt(t)); }
    const g = list.map((r, i) => {
      const beat = r.eps >= r.est;
      S('line', { x1: X(i), x2: X(i), y1: Y(r.est), y2: Y(r.eps), class: 'stem' });
      S('circle', { cx: X(i), cy: Y(r.est), r: 4.5, class: 'hollow' });
      return S('circle', { cx: X(i), cy: Y(r.eps), r: 5, class: 'dot' }, { fill: beat ? 'var(--up)' : 'var(--down)' });
    });
    xLabels(S, list.map((r) => r.label), X, H - 4, W, 48);
    return {
      n: list.length, at: (x) => Math.max(0, Math.min(list.length - 1, Math.floor(x / step))),
      show(i) { g.forEach((m, k) => m.classList.toggle('dim', k !== i)); const r = list[i], d = r.est !== 0 ? (r.eps / r.est - 1) * 100 : 0; return { x: X(i), y: Y(r.eps), title: r.label, lines: [{ label: 'Ergebnis', value: fmt(r.eps) }, { label: 'Erwartet', value: fmt(r.est) }, { label: r.eps >= r.est ? 'Übertroffen' : 'Verfehlt', value: `${d >= 0 ? '+' : '−'}${f1(Math.abs(d))} %` }] }; },
      hide() { g.forEach((m) => m.classList.remove('dim')); },
    };
  }, { height, label });
}

/** Tone of the news per week around zero, with the number of articles in the tooltip. */
export function tone({ days, height = 120, label = '' }) {
  const weeks = [];
  for (const d of days) { const t = Date.parse(d.day), k = Math.floor((t - 4 * 864e5) / (7 * 864e5)), l = weeks[weeks.length - 1]; if (l && l.k === k) { l.n += d.n; l.sum += d.v * d.n; } else weeks.push({ k, day: d.day, n: d.n, sum: d.v * d.n }); }
  const list = weeks.filter((w) => w.n > 0).map((w) => ({ ...w, v: w.sum / w.n }));
  if (list.length < 4) return h('div', { class: 'fv-empty' }, 'Zu wenig Nachrichten für einen Verlauf.');
  return plot(({ S, W, H }) => {
    const max = Math.max(0.3, ...list.map((x) => Math.abs(x.v))), pT = 16, pB = 34, mid = pT + (H - pT - pB) / 2, k = (H - pT - pB) / 2 / max, step = W / list.length, w = Math.min(16, Math.max(2, step - 2)), X = (i) => step * (i + 0.5);
    S('line', { x1: 0, x2: W, y1: mid, y2: mid, class: 'base' });
    S('text', { x: 0, y: 9, class: 'ax' }, null, 'freundlich'); S('text', { x: 0, y: H - pB + 13, class: 'ax' }, null, 'kritisch');
    const m = list.map((x, i) => S('path', { d: (x.v >= 0 ? roundedTop : roundedBottom)(X(i) - w / 2, x.v >= 0 ? mid - x.v * k : mid, w, Math.max(1, Math.abs(x.v) * k), 3) }, { fill: x.v >= 0 ? 'var(--up)' : 'var(--down)' }));
    xLabels(S, list.map((x) => new Date(x.day).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')), X, H - 4, W, 60);
    return { n: list.length, at: (x) => Math.max(0, Math.min(list.length - 1, Math.floor(x / step))), show(i) { m.forEach((e, j) => e.classList.toggle('dim', j !== i)); const x = list[i]; return { x: X(i), y: 8, title: `Woche vom ${new Date(x.day).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`, lines: [{ label: 'Ton', value: f1(x.v, 2) }, { label: 'Artikel', value: String(x.n) }] }; }, hide() { m.forEach((e) => e.classList.remove('dim')); } };
  }, { height, label });
}

/** Horizontal parts of a whole with their change, e.g. revenue by segment. Plain HTML, readable without hover. */
export function parts({ rows, fmt, color = 'var(--s1)' }) {
  const max = Math.max(...rows.map((r) => r.pct));
  return h('div', { class: 'parts' }, rows.map((r) => h('div', { class: 'part', title: r.title || '' },
    h('span', { class: 'pn' }, r.name), h('span', { class: 'pb' }, h('i', { style: { width: `${Math.max(1, (r.pct / max) * 100)}%`, background: r.muted ? 'var(--line)' : color } })),
    h('span', { class: 'pv' }, fmt ? fmt(r) : `${f1(r.pct)} %`), r.delta !== undefined ? h('span', { class: 'pd ' + (r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : '') }, `${r.delta >= 0 ? '+' : '−'}${f1(Math.abs(r.delta), 0)} %`) : null)));
}

/**
 * Companies between price and growth. Filled = in the depot, ring = watchlist.
 * @param {{points:{name,x,y,held,id}[], xLabel, yLabel, xf, yf, onPick}} o
 */
export function scatter({ points, xLabel, yLabel, xf, yf, onPick, height = 300, label = '' }) {
  const list = points.filter((p) => isNum(p.x) && isNum(p.y));
  if (list.length < 3) return h('div', { class: 'fv-empty' }, 'Dafür braucht es Zahlen von mindestens drei Aktien.');
  return plot(({ svg, S, W, H }) => {
    const pad = (a, b, k) => { const d = (b - a) * k || 1; return [a - d, b + d]; };
    const [x0, x1] = pad(Math.min(...list.map((p) => p.x)), Math.max(...list.map((p) => p.x)), 0.12), [y0, y1] = pad(Math.min(...list.map((p) => p.y)), Math.max(...list.map((p) => p.y)), 0.14);
    const pL = 40, pB = 34, pT = 10, pR = 12, X = (v) => pL + ((v - x0) / (x1 - x0)) * (W - pL - pR), Y = (v) => pT + ((y1 - v) / (y1 - y0)) * (H - pT - pB);
    for (const t of ticks(y0, y1, 4)) { S('line', { x1: pL, x2: W - pR, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }); S('text', { x: pL - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'ax' }, null, yf(t)); }
    for (const t of ticks(x0, x1, 5)) if (t >= 0) { S('line', { x1: X(t), x2: X(t), y1: pT, y2: H - pB, class: 'grid' }); S('text', { x: X(t), y: H - pB + 14, 'text-anchor': 'middle', class: 'ax' }, null, xf(t)); }
    S('text', { x: W - pR, y: H - 4, 'text-anchor': 'end', class: 'ax strong' }, null, xLabel + ' →');
    S('text', { x: pL + 4, y: pT + 8, class: 'ax strong' }, null, '↑ ' + yLabel);
    const taken = list.map((p) => ({ x0: X(p.x) - 7, x1: X(p.x) + 7, y0: Y(p.y) - 7, y1: Y(p.y) + 7 }));
    const dots = list.map((p) => {
      const cx = X(p.x), cy = Y(p.y), w = p.name.length * 6.1;
      const el = S('circle', { cx, cy, r: 6, class: p.held ? 'dot' : 'ring' }, { fill: p.held ? 'var(--s1)' : 'var(--panel)', stroke: p.held ? 'var(--panel)' : 'var(--s1)', cursor: 'pointer' });
      el.addEventListener('click', () => onPick?.(p));
      for (const [dx, dy, anchor] of [[10, 4, 'start'], [-10, 4, 'end'], [0, -11, 'middle'], [0, 19, 'middle']]) {
        const bx = anchor === 'start' ? cx + dx : anchor === 'end' ? cx + dx - w : cx - w / 2, b = { x0: bx, x1: bx + w, y0: cy + dy - 10, y1: cy + dy + 3 };
        if (b.x0 < pL || b.x1 > W || b.y0 < 0 || b.y1 > H - pB || taken.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0)) continue;
        taken.push(b);
        S('text', { x: cx + dx, y: cy + dy, 'text-anchor': anchor, class: 'val' }, null, p.name);
        break;
      }
      return el;
    });
    void svg;
    return {
      n: list.length, at: (x, y) => { let b = -1, best = 900; list.forEach((p, i) => { const d = (X(p.x) - x) ** 2 + (Y(p.y) - y) ** 2; if (d < best) { best = d; b = i; } }); return b; },
      show(i) { dots.forEach((d, k) => d.classList.toggle('dim', k !== i)); const p = list[i]; return { x: X(p.x), y: Y(p.y), title: p.name, lines: [{ label: xLabel, value: xf(p.x) }, { label: yLabel, value: yf(p.y) }, { value: p.held ? 'im Depot' : 'Watchlist' }] }; },
      hide() { dots.forEach((d) => d.classList.remove('dim')); },
    };
  }, { height, label });
}

/** Yield curves of several days over the time to maturity. */
export function curve({ rows, height = 240, label = '' }) {
  const COL = ['var(--s1)', 'var(--s2)', 'var(--mute)'];
  return plot(({ S, W, H }) => {
    const names = rows[0].points.map((p) => p.tenor), all = rows.flatMap((r) => r.points.map((p) => p.y)); let hi = Math.max(...all), lo = Math.min(...all); const d = (hi - lo) * 0.12 || 0.2; hi += d; lo -= d;
    const pL = 2, pR = 104, pT = 10, pB = 20, X = (i) => pL + 14 + (i / (names.length - 1)) * (W - pL - pR - 20), Y = (v) => pT + ((hi - v) / (hi - lo)) * (H - pT - pB);
    for (const t of ticks(lo, hi, 4)) { S('line', { x1: 0, x2: W - pR, y1: Y(t), y2: Y(t), class: 'grid' }); S('text', { x: 0, y: Y(t) - 3, class: 'ax' }, null, `${f1(t)} %`); }
    const ends = [];
    [...rows].reverse().forEach((r) => { const k = rows.indexOf(r), pts = r.points.map((p) => [names.indexOf(p.tenor), p.y]).filter((p) => p[0] >= 0); S('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(''), class: 'line' }, { stroke: COL[k], strokeDasharray: k === 2 ? '5 4' : '' }); const e = pts[pts.length - 1]; S('circle', { cx: X(e[0]), cy: Y(e[1]), r: 4, class: 'dot' }, { fill: COL[k] }); ends.push({ x: X(e[0]), y: Y(e[1]), label: r.label }); });
    ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);
    for (const e of ends) S('text', { x: e.x + 9, y: e.y + 4, class: 'val' }, null, e.label);
    xLabels(S, names.map((n) => n.replace('M', ' Mon.').replace('Y', ' J.')), X, H - 4, W - pR, 44);
    const cross = S('line', { y1: pT, y2: H - pB, class: 'cross' }); cross.style.display = 'none';
    return { n: names.length, at: (x) => Math.max(0, Math.min(names.length - 1, Math.round(((x - pL - 14) / (W - pL - pR - 20)) * (names.length - 1)))), show(i) { for (const a of ['x1', 'x2']) cross.setAttribute(a, X(i)); cross.style.display = ''; return { x: X(i), y: 12, title: names[i].replace('M', ' Monate').replace('Y', ' Jahre'), lines: rows.map((r, k) => { const p = r.points.find((q) => q.tenor === names[i]); return { color: COL[k], label: r.label, value: p ? `${f1(p.y, 2)} %` : '–' }; }) }; }, hide() { cross.style.display = 'none'; } };
  }, { height, label });
}

/** Tiny line without axes; stretches to the width of its box when `wide`. */
export function spark(values, { width = 96, height = 26, color = 'var(--s1)', wide = false } = {}) {
  const v = values.filter(isNum);
  if (v.length < 2) return h('span', { class: 'mute' }, '–');
  const hi = Math.max(...v), lo = Math.min(...v), X = (i) => 2 + (i / (values.length - 1)) * (width - (wide ? 4 : 8)), Y = (y) => 3 + ((hi - y) / (hi - lo || 1)) * (height - 6);
  const svg = h('svg:svg', { viewBox: `0 0 ${width} ${height}`, height, ...(wide ? { preserveAspectRatio: 'none' } : { width }), class: 'spark' + (wide ? ' wide' : ''), 'aria-hidden': 'true' });
  let d = '', pen = false; values.forEach((y, i) => { if (!isNum(y)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`; pen = true; });
  const from = values.findIndex(isNum), to = values.map(isNum).lastIndexOf(true);
  if (wide && v.length === to - from + 1) S(svg, 'path', { d: `${d}L${X(to)},${height}L${X(from)},${height}Z`, class: 'fillarea' }, { fill: color });
  S(svg, 'path', { d, class: 'line thin', 'vector-effect': 'non-scaling-stroke' }, { stroke: color });
  if (!wide) S(svg, 'circle', { cx: X(to), cy: Y(values[to]), r: 2.5 }, { fill: color });
  return svg;
}
