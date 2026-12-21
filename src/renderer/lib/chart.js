import { h, clear } from './dom.js';

/**
 * Small SVG line chart with hover, several series, a dashed baseline and trade markers.
 *
 * chart.set({
 *   series: [{ points: [{t, v}], color: 'var(--up)', width: 2, dash: '', area: true }],
 *   baseline: number | undefined,
 *   yFmt: v => string, tip: (i, pt) => [title, ...lines],
 *   markers: [{ t, type: 'BUY'|'SELL', label }],
 *   events: [{ t, label, tone: 'up'|'down', tip: [lines] }]   numbered badges under the time axis
 *   trades: [{ t, kind: 'new'|'buy'|'sell'|'exit'|'mixed', tip: [lines] }]   lane above the plot
 *   onEvent: i => void,   click on an event badge
 *   series[].label: direct label at the end of a line
 *   tip lines may be strings or { text, color }
 *   xFmt: t => string,
 *   domain: [from, to]   time axis with fixed ends (the day chart); the line may end earlier
 *   measure: (i, j) => ({ tone: 'up'|'down', lines: [...] })   text for the range between two
 *     points, picked by dragging across the chart; a click or Escape removes it
 *   measureKey: string   the picked range survives redraws as long as this stays the same
 *   empty: 'text when there are no points'
 * })
 */
export function lineChart(box) {
  box.classList.add('chartbox');
  const svg = h('svg:svg', { role: 'img', 'aria-label': 'Chart' });
  const tip = h('div', { class: 'tip', hidden: true });
  const empty = h('div', { class: 'empty', hidden: true });
  const readout = h('div', { class: 'measure', hidden: true });
  let measureKey;
  box.append(svg, readout, tip, empty);
  let cfg = null;
  let geo = null;
  let sel = null;    // picked range { a, b } as times
  let readoutBelow = false;
  let drag = null;   // while the button is down { i, x, moved }

  const S = (tag, attrs, style) => {
    const el = h('svg:' + tag, attrs);
    if (style) Object.assign(el.style, style);
    return el;
  };

  function draw() {
    clear(svg);
    tip.hidden = true;
    readout.hidden = true;
    const series = (cfg?.series || []).filter((s) => s.points && s.points.length > 1);
    if (!series.length) { empty.hidden = false; empty.textContent = cfg?.empty || 'Keine Daten'; geo = null; return; }
    empty.hidden = true;
    const W = box.clientWidth || 600;
    const H = box.clientHeight || 300;
    const hasTrades = (cfg.trades || []).length > 0;
    const hasEvents = (cfg.events || []).length > 0;
    const padL = 8, padR = 64, padT = hasTrades ? 26 : 10, padB = hasEvents ? 46 : 22;
    const main = series[0].points;
    const t0 = main[0].t, t1 = main[main.length - 1].t;
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (const p of s.points) if (Number.isFinite(p.v)) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
    if (Number.isFinite(cfg.baseline)) { lo = Math.min(lo, cfg.baseline); hi = Math.max(hi, cfg.baseline); }
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const padV = (hi - lo) * 0.08;
    lo -= padV; hi += padV;
    // index-based x for the main series keeps gaps (nights, weekends) out of the picture
    const n = main.length;
    const dom = cfg.domain && cfg.domain[1] > cfg.domain[0] ? cfg.domain : null;
    const XT = dom ? (t) => padL + Math.max(0, Math.min(1, (t - dom[0]) / (dom[1] - dom[0]))) * (W - padL - padR) : null;
    const X = dom ? (i) => XT(main[i].t) : (i) => padL + (i / (n - 1)) * (W - padL - padR);
    const Y = (v) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB);
    const idxOf = (t) => {
      let a = 0, b = n - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (main[m].t <= t) a = m; else b = m; }
      return Math.abs(main[a].t - t) <= Math.abs(main[b].t - t) ? a : b;
    };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // horizontal grid and y labels
    const ticks = 4;
    for (let k = 0; k <= ticks; k++) {
      const v = lo + ((hi - lo) * k) / ticks;
      const y = Y(v);
      svg.append(S('line', { x1: padL, x2: W - padR, y1: y, y2: y }, { stroke: 'var(--line)', strokeWidth: 1 }));
      const tx = S('text', { x: W - padR + 8, y: y + 4, 'font-size': 11 }, { fill: 'var(--mute)' });
      tx.textContent = (cfg.yFmt || String)(v);
      svg.append(tx);
    }
    if (Number.isFinite(cfg.baseline)) {
      svg.append(S('line', { x1: padL, x2: W - padR, y1: Y(cfg.baseline), y2: Y(cfg.baseline), 'stroke-dasharray': '4 4' }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0.7 }));
    }

    // series (other series are mapped onto the main series' x by time)
    series.forEach((s, si) => {
      const pts = si === 0 ? s.points.map((p, i) => [X(i), Y(p.v)]) : s.points.filter((p) => Number.isFinite(p.v)).map((p) => [X(idxOf(p.t)), Y(p.v)]);
      if (pts.length < 2) return;
      const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
      if (s.area) {
        svg.append(S('path', { d: `${d}L${pts[pts.length - 1][0].toFixed(1)},${H - padB}L${pts[0][0].toFixed(1)},${H - padB}Z` }, { fill: s.color, opacity: 0.08 }));
      }
      svg.append(S('path', { d, 'stroke-dasharray': s.dash || '' }, { fill: 'none', stroke: s.color, strokeWidth: s.width || 2, strokeLinejoin: 'round', strokeLinecap: 'round' }));
    });

    // direct labels at the line ends, pushed apart so they do not overlap
    const ends = series.filter((s) => s.label).map((s) => {
      const last = [...s.points].reverse().find((p) => Number.isFinite(p.v));
      return last ? { s, x: X(s === series[0] ? n - 1 : idxOf(last.t)), y: Y(last.v) } : null;
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
    for (const e of ends) {
      const tx = S('text', { x: Math.max(padL + 40, e.x - 6), y: Math.min(H - padB - 4, Math.max(padT + 10, e.y - 7)), 'font-size': 11, 'text-anchor': 'end', 'paint-order': 'stroke', 'font-weight': 600 },
        { fill: 'var(--ink)', stroke: 'var(--panel)', strokeWidth: 3, strokeLinejoin: 'round' });
      tx.textContent = e.s.label;
      svg.append(tx);
    }

    // own buys and sells in a lane above the plot
    const tradeGeo = [];
    for (const m of cfg.trades || []) {
      if (m.t < t0 - 864e5 || m.t > t1 + 864e5) continue;
      const x = X(idxOf(m.t)), y = 12;
      let mk;
      if (m.kind === 'new') mk = S('path', { d: `M${x},${y - 6} l6,10 h-12 z` }, { fill: 'var(--up)' });
      else if (m.kind === 'exit') mk = S('path', { d: `M${x},${y + 6} l6,-10 h-12 z` }, { fill: 'var(--down)' });
      else if (m.kind === 'sell') mk = S('path', { d: `M${x},${y + 5} l5,-8 h-10 z` }, { fill: 'none', stroke: 'var(--down)', strokeWidth: 1.5 });
      else if (m.kind === 'mixed') mk = S('path', { d: `M${x},${y - 5} l5,5 l-5,5 l-5,-5 z` }, { fill: 'var(--mute)' });
      else mk = S('circle', { cx: x, cy: y, r: 3 }, { fill: 'none', stroke: 'var(--up)', strokeWidth: 1.5 });
      mk.classList.add('trade-mk');
      svg.append(mk);
      tradeGeo.push({ x, m, el: mk });
    }

    // key events: a faint line through the plot and a numbered badge under the time axis
    const eventGeo = [];
    let lastX = -Infinity;
    (cfg.events || []).forEach((ev, k) => {
      if (ev.t < t0 - 864e5 || ev.t > t1 + 864e5) return;
      const xl = X(idxOf(ev.t));
      const x = Math.max(xl, lastX + 20);
      lastX = x;
      const y = H - padB + 13;
      svg.append(S('line', { x1: xl, x2: xl, y1: padT, y2: H - padB, 'stroke-dasharray': '2 3' }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0.35 }));
      const g = S('g', { class: 'ev-badge' + (ev.active ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': (ev.tip || [])[0] || ev.label });
      g.append(S('circle', { cx: x, cy: y, r: 9 }, { fill: ev.active ? (ev.tone === 'up' ? 'var(--up)' : 'var(--down)') : 'var(--panel)', stroke: ev.tone === 'up' ? 'var(--up)' : 'var(--down)', strokeWidth: 2 }));
      const tx = S('text', { x, y: y + 4, 'font-size': 11, 'text-anchor': 'middle', 'font-weight': 700 }, { fill: ev.active ? 'var(--panel)' : 'var(--ink)', pointerEvents: 'none' });
      tx.textContent = ev.label;
      g.append(tx);
      g.addEventListener('click', () => cfg.onEvent && cfg.onEvent(k));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cfg.onEvent && cfg.onEvent(k); } });
      svg.append(g);
      eventGeo.push({ x, ev });
    });

    // trade markers
    for (const m of cfg.markers || []) {
      if (m.t < t0 || m.t > t1 + 864e5) continue;
      const i = idxOf(m.t);
      const x = X(i), y = Y(main[i].v);
      const up = m.type === 'BUY';
      const tri = up ? `M${x},${y + 7} l-5,9 h10 z` : `M${x},${y - 7} l-5,-9 h10 z`;
      const mk = S('path', { d: tri }, { fill: up ? 'var(--up)' : 'var(--down)' });
      const title = h('svg:title');
      title.textContent = m.label;
      mk.append(title);
      svg.append(mk);
    }

    // x labels
    const xf = cfg.xFmt || ((t) => new Date(t).toLocaleDateString('de-DE'));
    const lab = (x, t, anchor) => { const e = S('text', { x, y: H - 4, 'font-size': 11, 'text-anchor': anchor }, { fill: 'var(--mute)' }); e.textContent = xf(t); svg.append(e); };
    if (dom) {
      for (const hour of [0, 6, 12, 18, 24]) {
        const t = new Date(dom[0]).setHours(hour, 0, 0, 0);
        const e = S('text', { x: XT(t), y: H - 4, 'font-size': 11, 'text-anchor': hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle' }, { fill: 'var(--mute)' });
        e.textContent = `${String(hour).padStart(2, '0')}:00`;
        svg.append(e);
      }
      // where the day stands right now
      const ex = X(n - 1), ey = Y(main[n - 1].v);
      svg.append(S('circle', { cx: ex, cy: ey, r: 8 }, { fill: series[0].color, opacity: 0.18 }), S('circle', { cx: ex, cy: ey, r: 3.5 }, { fill: series[0].color }));
    } else {
      lab(padL, t0, 'start');
      lab((W - padR + padL) / 2, main[Math.floor(n / 2)].t, 'middle');
      lab(W - padR, t1, 'end');
    }

    const vline = S('line', { y1: padT, y2: H - padB }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0 });
    const dot = S('circle', { r: 4 }, { fill: series[0].color, opacity: 0 });
    const band = S('g', { 'pointer-events': 'none' });
    svg.append(band, vline, dot);
    // which point of the main line belongs to a position on the axis
    const indexAt = (x) => (dom ? idxOf(dom[0] + ((x - padL) / (W - padL - padR)) * (dom[1] - dom[0]))
      : Math.max(0, Math.min(n - 1, Math.round(((x - padL) / (W - padL - padR)) * (n - 1)))));
    geo = { band, indexAt, X, Y, n, main, W, H, padT, padB, padL, padR, vline, dot, series, idxOf, tradeGeo, eventGeo };
    drawRange();
  }

  /** The picked range: tinted band, both end points and the difference above them. */
  function drawRange() {
    if (!geo) return;
    clear(geo.band);
    readout.hidden = true;
    if (!sel || !cfg.measure) return;
    let i = geo.idxOf(sel.a), j = geo.idxOf(sel.b);
    if (i > j) [i, j] = [j, i];
    if (i === j) return;
    const m = cfg.measure(i, j);
    const color = m.tone === 'down' ? 'var(--down)' : 'var(--up)';
    const x1 = geo.X(i), x2 = geo.X(j), bottom = geo.H - geo.padB;
    geo.band.append(S('rect', { x: x1, y: geo.padT, width: Math.max(1, x2 - x1), height: bottom - geo.padT }, { fill: color, opacity: 0.1 }));
    for (const k of [i, j]) {
      const x = geo.X(k), y = geo.Y(geo.main[k].v);
      geo.band.append(S('line', { x1: x, x2: x, y1: geo.padT, y2: bottom }, { stroke: color, strokeWidth: 1.2 }));
      geo.band.append(S('circle', { cx: x, cy: y, r: 4.5 }, { fill: color, stroke: 'var(--panel)', strokeWidth: 2 }));
    }
    fillLines(readout, m.lines);
    readout.hidden = false;
    readout.style.setProperty('--tone', color);
    const w = readout.offsetWidth, full = box.clientWidth || geo.W;
    const left = Math.max(0, Math.min(full - w, ((x1 + x2) / 2 / geo.W) * full - w / 2));
    readout.style.left = left + 'px';
    // above or below the lines, wherever there is more room under the readout
    const k = geo.W / full;
    let high = Infinity, low = -Infinity;
    geo.series.forEach((ser, si) => ser.points.forEach((p, q) => {
      if (!Number.isFinite(p.v)) return;
      const x = si === 0 ? geo.X(q) : geo.X(geo.idxOf(p.t));
      if (x >= left * k - 4 && x <= (left + w) * k + 4) { const y = geo.Y(p.v); high = Math.min(high, y); low = Math.max(low, y); }
    }));
    const below = high - geo.padT < readout.offsetHeight + 6 && bottom - low > high - geo.padT;
    readout.style.top = below ? 'auto' : '4px';
    readout.style.bottom = below ? geo.H - bottom + 6 + 'px' : 'auto';
    readoutBelow = below;
  }

  function clearRange() { if (sel) { sel = null; drawRange(); } }

  function fillLines(el, lines) {
    clear(el);
    const line = (l) => (l && typeof l === 'object' ? h('div', null, l.color ? h('i', { class: 'tip-dot', style: { background: l.color } }) : null, l.text) : h('div', null, l));
    el.append(h('b', null, typeof lines[0] === 'object' ? lines[0].text : lines[0]), ...lines.slice(1).map(line));
  }

  const showTip = (lines, px, r, below) => {
    fillLines(tip, lines);
    tip.hidden = false;
    tip.classList.toggle('low', Boolean(below));
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(r.width - tw, (px / geo.W) * r.width - tw / 2)) + 'px';
  };
  svg.addEventListener('pointermove', (e) => {
    if (!geo) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * geo.W;
    const y = ((e.clientY - r.top) / r.height) * geo.H;
    if (drag) {
      if (Math.abs(x - drag.x) > 4) drag.moved = true;
      if (drag.moved) {
        sel = { a: geo.main[drag.i].t, b: geo.main[geo.indexAt(x)].t };
        tip.hidden = true;
        geo.vline.style.opacity = 0;
        geo.dot.style.opacity = 0;
        drawRange();
      }
      return;
    }
    svg.style.cursor = cfg.measure && inPlot(y) ? 'crosshair' : '';
    // the lanes: own trades above, key events below
    const lane = y < geo.padT ? geo.tradeGeo : y > geo.H - geo.padB + 2 ? geo.eventGeo : null;
    if (lane && lane.length) {
      let best = null;
      for (const g of lane) if (!best || Math.abs(g.x - x) < Math.abs(best.x - x)) best = g;
      if (best && Math.abs(best.x - x) <= 12) {
        geo.vline.setAttribute('x1', best.x); geo.vline.setAttribute('x2', best.x); geo.vline.style.opacity = 0.35;
        geo.dot.style.opacity = 0;
        const item = best.m || best.ev;
        if (best.ev) svg.style.cursor = 'pointer';
        showTip(item.tip || [item.label || ''], best.x, r, lane === geo.eventGeo);
        return;
      }
    }
    const i = geo.indexAt(x);
    const p = geo.main[i];
    const px = geo.X(i), py = geo.Y(p.v);
    geo.vline.setAttribute('x1', px); geo.vline.setAttribute('x2', px); geo.vline.style.opacity = 0.35;
    geo.dot.setAttribute('cx', px); geo.dot.setAttribute('cy', py); geo.dot.style.opacity = 1;
    // next to a measured range the readout sits on top, so the tooltip moves down
    showTip(cfg.tip ? cfg.tip(i, p) : [String(p.v)], px, r, !readout.hidden && !readoutBelow);
  });
  const inPlot = (y) => y >= geo.padT - 4 && y <= geo.H - geo.padB + 2;
  svg.addEventListener('pointerdown', (e) => {
    if (!geo || !cfg.measure || e.button !== 0) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * geo.W;
    const y = ((e.clientY - r.top) / r.height) * geo.H;
    if (!inPlot(y)) return;
    e.preventDefault(); // no text selection while dragging
    drag = { i: geo.indexAt(x), x, moved: false };
    svg.setPointerCapture(e.pointerId);
  });
  const endDrag = (e) => {
    if (!drag) return;
    if (!drag.moved) clearRange(); // a plain click removes the range
    drag = null;
    if (svg.hasPointerCapture?.(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', () => { drag = null; });
  const onKey = (e) => { if (e.key === 'Escape') clearRange(); };
  document.addEventListener('keydown', onKey);
  svg.addEventListener('pointerleave', () => {
    if (!geo) return;
    tip.hidden = true;
    geo.vline.style.opacity = 0;
    geo.dot.style.opacity = 0;
  });

  const ro = new ResizeObserver(() => { if (cfg) draw(); });
  ro.observe(box);

  return {
    set(c) { if (!cfg || c.measureKey !== measureKey) sel = null; measureKey = c.measureKey; cfg = c; draw(); },
    loading(text = 'Lädt …') { cfg = null; sel = null; clear(svg); geo = null; readout.hidden = true; tip.hidden = true; empty.hidden = false; empty.textContent = text; },
    destroy() { ro.disconnect(); document.removeEventListener('keydown', onKey); },
  };
}
