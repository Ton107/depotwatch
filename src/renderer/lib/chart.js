import { h, clear } from './dom.js';

/**
 * Small SVG line chart with hover, several series, a dashed baseline and trade markers.
 *
 * chart.set({
 *   series: [{ points: [{t, v}], color: 'var(--up)', width: 2, dash: '', area: true }],
 *   baseline: number | undefined,
 *   yFmt: v => string, tip: (i, pt) => [title, ...lines],
 *   markers: [{ t, type: 'BUY'|'SELL', label }],
 *   xFmt: t => string,
 *   empty: 'text when there are no points'
 * })
 */
export function lineChart(box) {
  box.classList.add('chartbox');
  const svg = h('svg:svg', { role: 'img', 'aria-label': 'Chart' });
  const tip = h('div', { class: 'tip', hidden: true });
  const empty = h('div', { class: 'empty', hidden: true });
  box.append(svg, tip, empty);
  let cfg = null;
  let geo = null;

  const S = (tag, attrs, style) => {
    const el = h('svg:' + tag, attrs);
    if (style) Object.assign(el.style, style);
    return el;
  };

  function draw() {
    clear(svg);
    tip.hidden = true;
    const series = (cfg?.series || []).filter((s) => s.points && s.points.length > 1);
    if (!series.length) { empty.hidden = false; empty.textContent = cfg?.empty || 'Keine Daten'; geo = null; return; }
    empty.hidden = true;
    const W = box.clientWidth || 600;
    const H = box.clientHeight || 300;
    const padL = 8, padR = 64, padT = 10, padB = 22;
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
    const X = (i) => padL + (i / (n - 1)) * (W - padL - padR);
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
    lab(padL, t0, 'start');
    lab((W - padR + padL) / 2, main[Math.floor(n / 2)].t, 'middle');
    lab(W - padR, t1, 'end');

    const vline = S('line', { y1: padT, y2: H - padB }, { stroke: 'var(--mute)', strokeWidth: 1, opacity: 0 });
    const dot = S('circle', { r: 4 }, { fill: series[0].color, opacity: 0 });
    svg.append(vline, dot);
    geo = { X, Y, n, main, W, vline, dot, series, idxOf };
  }

  svg.addEventListener('pointermove', (e) => {
    if (!geo) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * geo.W;
    const i = Math.max(0, Math.min(geo.n - 1, Math.round(((x - 8) / (geo.W - 72)) * (geo.n - 1))));
    const p = geo.main[i];
    const px = geo.X(i), py = geo.Y(p.v);
    geo.vline.setAttribute('x1', px); geo.vline.setAttribute('x2', px); geo.vline.style.opacity = 0.35;
    geo.dot.setAttribute('cx', px); geo.dot.setAttribute('cy', py); geo.dot.style.opacity = 1;
    const lines = cfg.tip ? cfg.tip(i, p) : [String(p.v)];
    clear(tip);
    tip.append(h('b', null, lines[0]), ...lines.slice(1).map((l) => h('div', null, l)));
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(r.width - tw, (px / geo.W) * r.width - tw / 2)) + 'px';
  });
  svg.addEventListener('pointerleave', () => {
    if (!geo) return;
    tip.hidden = true;
    geo.vline.style.opacity = 0;
    geo.dot.style.opacity = 0;
  });

  const ro = new ResizeObserver(() => { if (cfg) draw(); });
  ro.observe(box);

  return {
    set(c) { cfg = c; draw(); },
    loading(text = 'Lädt …') { cfg = null; clear(svg); geo = null; empty.hidden = false; empty.textContent = text; },
    destroy() { ro.disconnect(); },
  };
}
