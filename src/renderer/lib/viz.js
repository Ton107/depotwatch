import { h } from './dom.js';

/*
 * More chart forms next to the line chart: donut (shares of a whole), treemap ("depot map":
 * area = weight, colour = change) and columns (monthly returns). Plain SVG and HTML, themed
 * with CSS variables, with a hover layer on every mark.
 */

const S = (tag, attrs) => h('svg:' + tag, attrs);
const r1 = (v) => Math.round(v * 10) / 10;

/** Categorical slots in fixed order; a series never gets a new hue, past 7 it folds into "Weitere". */
export const SLOTS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];
const OTHER = 'var(--s-other)';

/** Keeps the 6 largest items and folds the rest into one "Weitere" slice. */
export function foldItems(items, max = 7) {
  const list = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  if (list.length <= max) return list;
  const keep = list.slice(0, max - 1);
  const rest = list.slice(max - 1);
  return [...keep, { label: `Weitere (${rest.length})`, value: rest.reduce((a, x) => a + x.value, 0), color: OTHER, other: true, title: rest.map((x) => x.label).join(', ') }];
}

/**
 * Donut with a legend. items: [{ label, value, color?, onclick? }]; colours default to the slots.
 * o.format(v, share) for the legend, o.center = { label, value } when nothing is hovered,
 * o.ring = optional inner ring [{ value, color }] (e.g. the target next to the actual split).
 */
export function donut(items, o = {}) {
  const size = o.size || 180;
  const list = items.map((x, i) => ({ ...x, color: x.color || SLOTS[i] || OTHER }));
  const total = list.reduce((a, x) => a + (x.value > 0 ? x.value : 0), 0);
  const fmt = o.format || ((v, share) => `${r1(share * 100).toLocaleString('de-DE')} %`);
  const box = h('div', { class: 'donut' + (o.compact ? ' compact' : '') });
  const svg = S('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: 'img', 'aria-label': o.label || 'Kuchendiagramm' });
  const cx = size / 2, R = size / 2 - 2, w = o.ring ? 22 : 28;
  const cLabel = h('span', { class: 'donut-k' }), cValue = h('b', { class: 'donut-v' });
  const center = h('div', { class: 'donut-c' }, cValue, cLabel);
  const legend = h('ul', { class: 'donut-legend' });
  const idle = () => { cValue.textContent = o.center?.value ?? ''; cLabel.textContent = o.center?.label ?? ''; marks.forEach((m) => m.classList.remove('dim')); rows.forEach((r) => r.classList.remove('on')); };
  const marks = [], rows = [];

  function arcPath(a0, a1, ro, ri) {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const p = (a, r) => [cx + r * Math.sin(a), cx - r * Math.cos(a)];
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = p(a0, ro), [x1, y1] = p(a1, ro), [x2, y2] = p(a1, ri), [x3, y3] = p(a0, ri);
    return `M${x0} ${y0}A${ro} ${ro} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${ri} ${ri} 0 ${big} 0 ${x3} ${y3}Z`;
  }
  function ring(data, ro, ri, interactive) {
    const sum = data.reduce((a, x) => a + (x.value > 0 ? x.value : 0), 0);
    if (!sum) return;
    let a = 0;
    data.forEach((x, i) => {
      if (!(x.value > 0)) return;
      const a1 = a + (x.value / sum) * Math.PI * 2;
      const path = S('path', { d: arcPath(a, a1, ro, ri), class: 'donut-seg' + (x.onclick ? ' click' : '') });
      path.style.fill = x.color;
      if (interactive) {
        path.addEventListener('mouseenter', () => focus(i));
        path.addEventListener('mouseleave', idle);
        if (x.onclick) path.addEventListener('click', x.onclick);
        marks[i] = path;
      }
      svg.append(path);
      a = a1;
    });
  }
  function focus(i) {
    const x = list[i];
    cValue.textContent = (o.centerFormat || ((v, share) => `${r1(share * 100).toLocaleString('de-DE')} %`))(x.value, total ? x.value / total : 0);
    cLabel.textContent = x.label;
    marks.forEach((m, j) => m && m.classList.toggle('dim', j !== i));
    rows.forEach((r, j) => r.classList.toggle('on', j === i));
  }

  ring(list, R, R - w, true);
  if (o.ring) ring(o.ring, R - w - 4, R - w - 14, false);
  list.forEach((x, i) => {
    const li = h('li', { class: x.onclick ? 'click' : '', title: x.title || '', onmouseenter: () => focus(i), onmouseleave: idle, onclick: x.onclick || null },
      h('i', { style: { background: x.color } }),
      h('span', { class: 'donut-l' }, x.label),
      h('span', { class: 'num' }, fmt(x.value, total ? x.value / total : 0)));
    rows.push(li);
    legend.append(li);
  });
  idle();
  box.append(h('div', { class: 'donut-fig', style: { width: size + 'px', height: size + 'px' } }, svg, center));
  if (o.legend !== false) box.append(legend);
  return box;
}

/** Squarified treemap layout: items with .value > 0 → rectangles {x, y, w, h} in a W×H box. */
export function squarify(items, W, H) {
  const list = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const total = list.reduce((a, x) => a + x.value, 0);
  if (!total || W <= 0 || H <= 0) return [];
  const scale = (W * H) / total;
  const out = [];
  let x = 0, y = 0, w = W, hh = H;
  let row = [];
  const worst = (r, side) => {
    const s = r.reduce((a, it) => a + it.value * scale, 0);
    let max = 0, min = Infinity;
    for (const it of r) { const v = it.value * scale; max = Math.max(max, v); min = Math.min(min, v); }
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
  };
  const layout = (r) => {
    const s = r.reduce((a, it) => a + it.value * scale, 0);
    if (w >= hh) {
      const cw = s / hh; let cy = y;
      for (const it of r) { const ch = (it.value * scale) / cw; out.push({ item: it, x, y: cy, w: cw, h: ch }); cy += ch; }
      x += cw; w -= cw;
    } else {
      const rh = s / w; let cx = x;
      for (const it of r) { const cw = (it.value * scale) / rh; out.push({ item: it, x: cx, y, w: cw, h: rh }); cx += cw; }
      y += rh; hh -= rh;
    }
  };
  for (const it of list) {
    const side = Math.min(w, hh);
    if (!row.length || worst([...row, it], side) <= worst(row, side)) row.push(it);
    else { layout(row); row = [it]; }
  }
  if (row.length) layout(row);
  return out;
}

/**
 * Depot map: tile area = weight, colour = change (green up, red down, grey around zero).
 * items: [{ label, value, change (in %), detail, onclick }], o.scale = change at full colour.
 */
export function treemap(items, o = {}) {
  const box = h('div', { class: 'tmap', style: { height: (o.height || 300) + 'px' } });
  const tip = h('div', { class: 'tip', hidden: true });
  const scale = o.scale || 3;
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W) return;
    box.replaceChildren(tip);
    for (const t of squarify(items, W, H)) {
      const c = t.item.change;
      const mag = Number.isFinite(c) ? Math.min(1, Math.abs(c) / scale) : 0;
      const tone = !Number.isFinite(c) || Math.abs(c) < scale * 0.05 ? 'var(--line)' : c > 0 ? 'var(--up)' : 'var(--down)';
      const tile = h('button', { type: 'button', class: 'tmap-tile', onclick: t.item.onclick || null, 'aria-label': `${t.item.label} ${t.item.detail || ''}` },
        t.w > 54 && t.h > 30 ? h('b', null, t.item.label) : null,
        t.w > 54 && t.h > 46 ? h('span', null, t.item.detail || '') : null);
      Object.assign(tile.style, {
        left: t.x + 'px', top: t.y + 'px', width: Math.max(0, t.w) + 'px', height: Math.max(0, t.h) + 'px',
        background: `color-mix(in srgb, ${tone} ${Math.round(14 + mag * 56)}%, var(--panel))`,
        fontSize: t.w > 160 && t.h > 80 ? '14px' : '12px',
      });
      tile.addEventListener('mouseenter', () => {
        tip.replaceChildren(h('b', null, t.item.label), ...(t.item.tip || [t.item.detail || '']).map((l) => h('div', null, l)));
        tip.hidden = false;
        const left = Math.min(Math.max(0, t.x + t.w / 2 - 80), W - 170);
        Object.assign(tip.style, { left: left + 'px', top: (t.y + t.h + 6 > H - 60 ? Math.max(0, t.y - 64) : t.y + t.h + 6) + 'px' });
      });
      tile.addEventListener('mouseleave', () => { tip.hidden = true; });
      box.append(tile);
    }
  };
  new ResizeObserver(draw).observe(box);
  requestAnimationFrame(draw);
  return box;
}

/**
 * Columns around a zero line, e.g. return per month. items: [{ label, value, tip: [lines] }].
 * Positive columns use --up, negative --down; the axis labels sit at the zero line and the ends.
 */
export function columns(items, o = {}) {
  const box = h('div', { class: 'cols chartbox', style: { height: (o.height || 220) + 'px' } });
  const tip = h('div', { class: 'tip', hidden: true });
  const fmt = o.format || ((v) => `${r1(v).toLocaleString('de-DE')} %`);
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !items.length) return;
    const svg = S('svg', { width: W, height: H, role: 'img', 'aria-label': o.label || 'Säulendiagramm' });
    const padL = 6, padR = 52, padT = 10, padB = 22;
    const vals = items.map((x) => x.value).filter(Number.isFinite);
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals);
    const span = max - min || 1;
    const y = (v) => padT + ((max - v) / span) * (H - padT - padB);
    const band = (W - padL - padR) / items.length;
    const bw = Math.max(3, Math.min(28, band - 2));
    // recessive grid: zero line and the extremes
    for (const v of [...new Set([max, 0, min])]) {
      svg.append(S('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }));
      const t = S('text', { x: W - padR + 6, y: y(v) + 4, class: 'axis' }); t.textContent = fmt(v); svg.append(t);
    }
    items.forEach((x, i) => {
      if (!Number.isFinite(x.value)) return;
      const cx = padL + band * i + band / 2;
      const y0 = y(0), y1 = y(x.value);
      const hgt = Math.max(1, Math.abs(y1 - y0));
      const top = Math.min(y0, y1);
      const rad = Math.min(4, hgt, bw / 2);
      // rounded at the data end only, square at the zero line
      const up = x.value >= 0;
      const d = up
        ? `M${cx - bw / 2} ${y0}V${top + rad}Q${cx - bw / 2} ${top} ${cx - bw / 2 + rad} ${top}H${cx + bw / 2 - rad}Q${cx + bw / 2} ${top} ${cx + bw / 2} ${top + rad}V${y0}Z`
        : `M${cx - bw / 2} ${y0}V${top + hgt - rad}Q${cx - bw / 2} ${top + hgt} ${cx - bw / 2 + rad} ${top + hgt}H${cx + bw / 2 - rad}Q${cx + bw / 2} ${top + hgt} ${cx + bw / 2} ${top + hgt - rad}V${y0}Z`;
      const bar = S('path', { d, class: 'col ' + (up ? 'up' : 'down') });
      const hit = S('rect', { x: padL + band * i, y: padT, width: band, height: H - padT - padB, class: 'hit' });
      hit.addEventListener('mouseenter', () => {
        bar.classList.add('on');
        tip.replaceChildren(h('b', null, x.label), ...(x.tip || [fmt(x.value)]).map((l) => h('div', null, l)));
        tip.hidden = false;
        tip.style.left = Math.min(Math.max(0, cx - 70), W - 160) + 'px';
      });
      hit.addEventListener('mouseleave', () => { bar.classList.remove('on'); tip.hidden = true; });
      svg.append(bar, hit);
      if (x.short && (items.length <= 14 || i % 2 === 0)) {
        const t = S('text', { x: cx, y: H - 6, class: 'axis', 'text-anchor': 'middle' }); t.textContent = x.short; svg.append(t);
      }
    });
    box.replaceChildren(svg, tip);
  };
  new ResizeObserver(draw).observe(box);
  requestAnimationFrame(draw);
  return box;
}
